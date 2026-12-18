import { q, pool, ensureSchema } from '@/lib/db';
import { usuario } from '@/lib/auth';
import { ok, erro, origemOk, corpo, texto, numero, dataISO, mesISO, idOk } from '@/lib/http';

export const runtime = 'nodejs';

const MET = { credito: 'credit', debito: 'debit', pix: 'pix', dinheiro: 'cash', outro: 'other' };
const MET_INV = Object.fromEntries(Object.entries(MET).map(([a, b]) => [b, a]));
const BR = (col) => `to_char(${col} AT TIME ZONE 'America/Sao_Paulo','YYYY-MM-DD')`;
const quando = (d) => `${d}T12:00:00-03:00`;
const n = (v) => (v == null ? null : Number(v));

export async function GET() {
  const u = await usuario();
  if (!u) return erro('Entre de novo.', 401);
  const id = [u.id];
  const [tx, rec, cards, bud, goals, inv, notif] = await Promise.all([
    q(`SELECT id, type, amount, description, category, ${BR('date')} d, payment_method, is_recurring, card_id, recurring_id,
        installment_group, installment_no, installment_total, invoice_card_id, invoice_due_month
       FROM transactions WHERE user_id = $1 ORDER BY date DESC, created_at DESC`, id),
    q('SELECT * FROM recurring WHERE user_id = $1 ORDER BY created_at', id),
    q('SELECT * FROM cards WHERE user_id = $1 ORDER BY created_at', id),
    q('SELECT category, amount FROM budgets WHERE user_id = $1', id),
    q('SELECT * FROM goals WHERE user_id = $1 ORDER BY created_at', id),
    q(`SELECT id, type, amount, yield_rate, yield_period, name, ${BR('start_date')} ini, CASE WHEN maturity_date IS NULL THEN NULL ELSE ${BR('maturity_date')} END venc
       FROM investments WHERE user_id = $1 ORDER BY created_at`, id),
    q('SELECT key, state FROM notification_state WHERE user_id = $1', id),
  ]);
  return ok({
    usuario: { id: u.id, nome: u.name, email: u.email, optMail: !!u.email_opt_in, termos: !!u.terms_accepted_at },
    tx: tx.rows.map((t) => {
      const o = { id: t.id, tipo: t.type === 'income' ? 'entrada' : 'saida', v: n(t.amount), desc: t.description, cat: t.category, d: t.d, met: MET_INV[t.payment_method] || null };
      if (t.card_id) o.card = t.card_id;
      if (t.recurring_id) o.rec = t.recurring_id;
      if (t.installment_total) { o.parc = [t.installment_no, t.installment_total]; o.grupo = t.installment_group; }
      else { const m = /\((\d+)\/(\d+)\)$/.exec(t.description); if (m) o.parc = [+m[1], +m[2]]; } /* parcelas do app antigo */
      if (t.invoice_card_id) o.fat = { card: t.invoice_card_id, v: t.invoice_due_month };
      if (t.is_recurring) o.antigaRecorrente = true;
      return o;
    }),
    rec: rec.rows.map((r) => ({ id: r.id, tipo: r.type, desc: r.description, cat: r.category, met: MET_INV[r.payment_method] || 'pix', dia: r.day, base: n(r.base_amount), varia: r.varies })),
    cards: cards.rows.map((c) => ({ id: c.id, banco: c.bank, nome: c.nickname, lim: n(c.credit_limit), venc: c.due_day, modo: c.close_mode, dias: c.close_days, fecha: c.close_day })),
    budget: Object.fromEntries(bud.rows.map((b) => [b.category, n(b.amount)])),
    goals: goals.rows.map((g) => ({ id: g.id, nome: g.name, alvo: n(g.target), atual: n(g.saved), prazo: g.deadline })),
    inv: inv.rows.map((i) => ({ id: i.id, tipo: i.type, nome: i.name || '', v: n(i.amount), taxa: n(i.yield_rate), per: i.yield_period === 'monthly' ? 'mensal' : 'anual', ini: i.ini, venc: i.venc || '' })),
    lidos: Object.fromEntries(notif.rows.filter((x) => x.state === 'lido').map((x) => [x.key, 1])),
    limpos: Object.fromEntries(notif.rows.filter((x) => x.state === 'limpo').map((x) => [x.key, 1])),
  });
}

/* ---------- validação e gravação por tipo (sempre presas ao usuário logado) ---------- */
const SALVAR = {
  tx(uid, t, c) {
    if (!idOk(t.id) || !['entrada', 'saida'].includes(t.tipo) || !numero(t.v, 0.01, 1e9) || !texto(t.desc, 1, 200) || !texto(t.cat, 1, 60) || !dataISO(t.d))
      throw new Error('Lançamento inválido.');
    if (t.met != null && !MET[t.met]) throw new Error('Forma de pagamento inválida.');
    const parc = Array.isArray(t.parc) && t.grupo ? t.parc : null;
    return c.query(
      `INSERT INTO transactions (id, user_id, type, amount, description, category, date, payment_method, card_id, recurring_id,
         installment_group, installment_no, installment_total, invoice_card_id, invoice_due_month)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
       ON CONFLICT (id) DO UPDATE SET type=$3, amount=$4, description=$5, category=$6, date=$7, payment_method=$8, card_id=$9, recurring_id=$10,
         installment_group=$11, installment_no=$12, installment_total=$13, invoice_card_id=$14, invoice_due_month=$15
       WHERE transactions.user_id = $2`,
      [t.id, uid, t.tipo === 'entrada' ? 'income' : 'expense', t.v, t.desc.trim(), t.cat.trim(), quando(t.d), t.met ? MET[t.met] : null,
        idOk(t.card) ? t.card : null, idOk(t.rec) ? t.rec : null, parc ? String(t.grupo).slice(0, 64) : null, parc ? parc[0] : null, parc ? parc[1] : null,
        t.fat && idOk(t.fat.card) ? t.fat.card : null, t.fat && mesISO(t.fat.v) ? t.fat.v : null]);
  },
  rec(uid, r, c) {
    if (!idOk(r.id) || !['entrada', 'saida'].includes(r.tipo) || !texto(r.desc, 1, 200) || !texto(r.cat, 1, 60) || !numero(r.dia, 1, 31) || !numero(r.base, 0.01, 1e9))
      throw new Error('Conta fixa inválida.');
    return c.query(
      `INSERT INTO recurring (id, user_id, type, description, category, payment_method, day, base_amount, varies) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET type=$3, description=$4, category=$5, payment_method=$6, day=$7, base_amount=$8, varies=$9 WHERE recurring.user_id = $2`,
      [r.id, uid, r.tipo, r.desc.trim(), r.cat.trim(), MET[r.met] || 'pix', r.dia, r.base, !!r.varia]);
  },
  card(uid, k, c) {
    if (!idOk(k.id) || !texto(k.banco, 1, 40) || !texto(k.nome, 1, 40) || !numero(k.lim ?? 0, 0, 1e9) || !numero(k.venc, 1, 31) || !['antes', 'fixo'].includes(k.modo)
      || !numero(k.dias, 1, 25) || !numero(k.fecha, 1, 31)) throw new Error('Cartão inválido.');
    return c.query(
      `INSERT INTO cards (id, user_id, bank, nickname, credit_limit, due_day, close_mode, close_days, close_day) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET bank=$3, nickname=$4, credit_limit=$5, due_day=$6, close_mode=$7, close_days=$8, close_day=$9 WHERE cards.user_id = $2`,
      [k.id, uid, k.banco.trim(), k.nome.trim(), k.lim || 0, k.venc, k.modo, k.dias, k.fecha]);
  },
  goal(uid, g, c) {
    if (!idOk(g.id) || !texto(g.nome, 2, 80) || !numero(g.alvo, 1, 1e9) || !numero(g.atual, 0, 1e9) || !mesISO(g.prazo)) throw new Error('Meta inválida.');
    return c.query(
      `INSERT INTO goals (id, user_id, name, target, saved, deadline) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (id) DO UPDATE SET name=$3, target=$4, saved=$5, deadline=$6 WHERE goals.user_id = $2`,
      [g.id, uid, g.nome.trim(), g.alvo, g.atual, g.prazo]);
  },
  inv(uid, i, c) {
    if (!idOk(i.id) || !texto(i.tipo, 1, 60) || !numero(i.v, 0.01, 1e9) || !numero(i.taxa, -100, 1000) || !['anual', 'mensal'].includes(i.per) || !dataISO(i.ini)
      || (i.venc && !dataISO(i.venc))) throw new Error('Investimento inválido.');
    return c.query(
      `INSERT INTO investments (id, user_id, type, amount, yield_rate, yield_period, start_date, maturity_date, name) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (id) DO UPDATE SET type=$3, amount=$4, yield_rate=$5, yield_period=$6, start_date=$7, maturity_date=$8, name=$9 WHERE investments.user_id = $2`,
      [i.id, uid, i.tipo.trim(), i.v, i.taxa, i.per === 'mensal' ? 'monthly' : 'annual', quando(i.ini), i.venc ? quando(i.venc) : null, (i.nome || '').trim().slice(0, 80) || null]);
  },
  notif(uid, x, c) {
    if (typeof x.k !== 'string' || x.k.length > 120 || !['lido', 'limpo'].includes(x.estado)) throw new Error('Aviso inválido.');
    return c.query(
      `INSERT INTO notification_state (user_id, key, state) VALUES ($1,$2,$3) ON CONFLICT (user_id, key) DO UPDATE SET state = CASE WHEN notification_state.state = 'limpo' THEN 'limpo' ELSE $3 END, updated_at = now()`,
      [uid, x.k, x.estado]);
  },
};
const TABELA = { tx: 'transactions', rec: 'recurring', card: 'cards', goal: 'goals', inv: 'investments' };

export async function POST(req) {
  if (!origemOk(req)) return erro('Origem não permitida', 403);
  const u = await usuario();
  if (!u) return erro('Entre de novo.', 401);
  await ensureSchema();
  const b = await corpo(req);
  if (!b) return erro('Pedido inválido');
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    if (b.acao === 'salvar') {
      const lista = Array.isArray(b.itens) ? b.itens : [b.item];
      if (!SALVAR[b.tipo] || lista.length < 1 || lista.length > 120) throw new Error('Pedido inválido');
      for (const it of lista) {
        const r = await SALVAR[b.tipo](u.id, it || {}, c);
        if (b.tipo !== 'notif' && r.rowCount !== 1) throw new Error('Item não encontrado.');
      }
    } else if (b.acao === 'apagar') {
      const ids = Array.isArray(b.ids) ? b.ids : [b.id];
      if (!TABELA[b.tipo] || !ids.length || ids.length > 120 || !ids.every(idOk)) throw new Error('Pedido inválido');
      await c.query(`DELETE FROM ${TABELA[b.tipo]} WHERE user_id = $1 AND id = ANY($2)`, [u.id, ids]);
    } else if (b.acao === 'orcamento') {
      const e = Object.entries(b.budget || {});
      if (e.length > 30 || !e.every(([k, v]) => texto(k, 1, 60) && numero(v, 0, 1e9))) throw new Error('Orçamento inválido.');
      await c.query('DELETE FROM budgets WHERE user_id = $1', [u.id]);
      for (const [k, v] of e) await c.query('INSERT INTO budgets (user_id, category, amount) VALUES ($1,$2,$3)', [u.id, k, v]);
    } else if (b.acao === 'emails') {
      await c.query('UPDATE users SET email_opt_in = $2 WHERE id = $1', [u.id, b.optMail === true]);
    } else if (b.acao === 'pedido') {
      if (!texto(b.tipoPedido, 2, 60) || !texto(b.mensagem, 5, 1000)) throw new Error('Escreva um pouco mais para a gente entender.');
      await c.query('INSERT INTO privacy_requests (id, user_id, kind, message) VALUES (gen_random_uuid()::text, $1, $2, $3)', [u.id, b.tipoPedido.trim(), b.mensagem.trim()]);
    } else throw new Error('Pedido inválido');
    await c.query('COMMIT');
    return ok();
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    const msg = e?.message && !/[a-z_]+\s*\(|syntax|relation|column/i.test(e.message) ? e.message : 'Não deu para salvar. Tente de novo.';
    if (!/inválid|encontrado|Escreva/.test(msg)) console.error('dados', e);
    return erro(msg);
  } finally {
    c.release();
  }
}
