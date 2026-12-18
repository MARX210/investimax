import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { q, ensureSchema, pool } from '@/lib/db';
import { criarSessao, encerrarSessao, usuario, chave } from '@/lib/auth';
import { ok, erro, origemOk, corpo, texto, emailOk } from '@/lib/http';
import { emailAtivo, enviarCodigo } from '@/lib/email';

export const runtime = 'nodejs';

const senhaOk = (s) => typeof s === 'string' && s.length >= 8 && new TextEncoder().encode(s).length <= 72;
const pub = (u) => ({ id: u.id, nome: u.name, email: u.email, optMail: !!u.email_opt_in, termos: !!u.terms_accepted_at });
const hashCodigo = (c) => crypto.createHmac('sha256', process.env.JWT_SECRET).update(c).digest('hex');

async function muitasTentativas(email) {
  const r = await q(`SELECT count(*)::int n FROM login_attempts WHERE email = $1 AND at > now() - interval '15 minutes'`, [email]);
  return r.rows[0].n >= 10;
}

export async function GET(req, { params }) {
  const { acao } = await params;
  if (acao !== 'eu') return erro('Não encontrado', 404);
  const u = await usuario();
  return u ? ok({ usuario: pub(u), email: emailAtivo() }) : ok({ usuario: null, email: emailAtivo() });
}

export async function POST(req, { params }) {
  const { acao } = await params;
  if (!origemOk(req)) return erro('Origem não permitida', 403);
  await ensureSchema();
  const b = await corpo(req);
  if (!b) return erro('Pedido inválido');

  if (acao === 'cadastro') {
    const nome = String(b.nome || '').trim(), email = String(b.email || '').trim().toLowerCase();
    if (!texto(nome, 2, 100)) return erro('Nome muito curto.');
    if (!emailOk(email)) return erro('E-mail inválido.');
    if (!senhaOk(b.senha)) return erro('A senha deve ter de 8 a 72 caracteres.');
    if (b.termos !== true) return erro('Para criar a conta, aceite os Termos e a Política de privacidade.');
    const ja = await q('SELECT 1 FROM users WHERE lower(email) = $1', [email]);
    if (ja.rowCount) return erro('Já existe uma conta com esse e-mail. Tente entrar ou use "Esqueci minha senha".');
    const hash = await bcrypt.hash(b.senha, 10);
    const r = await q(
      `INSERT INTO users (id, name, email, password_hash, terms_accepted_at, email_opt_in) VALUES ($1,$2,$3,$4,now(),$5) RETURNING *`,
      [crypto.randomUUID(), nome, email, hash, b.optMail === true]);
    try { await criarSessao(r.rows[0]); }
    catch (e) { await q('DELETE FROM users WHERE id = $1', [r.rows[0].id]); throw e; } /* não deixa conta pela metade */
    return ok({ usuario: pub(r.rows[0]) });
  }

  if (acao === 'entrar') {
    const email = String(b.email || '').trim().toLowerCase();
    if (!emailOk(email) || typeof b.senha !== 'string' || !b.senha) return erro('E-mail ou senha incorretos.');
    if (await muitasTentativas(email)) return erro('Muitas tentativas. Espere 15 minutos ou use "Esqueci minha senha".', 429);
    const r = await q('SELECT * FROM users WHERE lower(email) = $1', [email]);
    const u = r.rows[0];
    const certo = u ? await bcrypt.compare(b.senha.slice(0, 200), u.password_hash) : false;
    if (!certo) {
      await q('INSERT INTO login_attempts (email) VALUES ($1)', [email]);
      return erro('E-mail ou senha incorretos.', 401);
    }
    await q('DELETE FROM login_attempts WHERE email = $1 OR at < now() - interval \'1 day\'', [email]);
    await criarSessao(u);
    return ok({ usuario: pub(u) });
  }

  if (acao === 'sair') { await encerrarSessao(); return ok(); }

  /* contas antigas: aceitar os termos novos no primeiro acesso */
  if (acao === 'aceitar') {
    const u = await usuario(); if (!u) return erro('Entre de novo.', 401);
    if (b.termos !== true) return erro('Aceite os termos para continuar.');
    await q('UPDATE users SET terms_accepted_at = now(), email_opt_in = $2 WHERE id = $1', [u.id, b.optMail === true]);
    return ok();
  }

  if (acao === 'senha') {
    const u = await usuario(); if (!u) return erro('Entre de novo.', 401);
    if (!senhaOk(b.nova)) return erro('A nova senha deve ter de 8 a 72 caracteres.');
    const r = await q('SELECT password_hash FROM users WHERE id = $1', [u.id]);
    if (!(await bcrypt.compare(String(b.atual || ''), r.rows[0].password_hash))) return erro('A senha atual está errada.', 401);
    const nu = await q('UPDATE users SET password_hash = $2, session_version = session_version + 1 WHERE id = $1 RETURNING *', [u.id, await bcrypt.hash(b.nova, 10)]);
    await criarSessao(nu.rows[0]);
    return ok();
  }

  if (acao === 'excluir') {
    const u = await usuario(); if (!u) return erro('Entre de novo.', 401);
    const r = await q('SELECT password_hash FROM users WHERE id = $1', [u.id]);
    if (!(await bcrypt.compare(String(b.senha || ''), r.rows[0].password_hash))) return erro('Senha incorreta.', 401);
    const c = await pool.connect();
    try {
      await c.query('BEGIN');
      for (const t of ['transactions', 'investments', 'cards', 'recurring', 'budgets', 'goals', 'notification_state', 'privacy_requests', 'password_resets'])
        await c.query(`DELETE FROM ${t} WHERE user_id = $1`, [u.id]);
      await c.query('DELETE FROM users WHERE id = $1', [u.id]);
      await c.query('COMMIT');
    } catch (e) { await c.query('ROLLBACK'); throw e; } finally { c.release(); }
    await encerrarSessao();
    return ok();
  }

  /* esqueci minha senha: código de 6 números por e-mail, 15 minutos, 5 tentativas */
  if (acao === 'esqueci') {
    if (!emailAtivo()) return erro('A recuperação por e-mail ainda não está ligada. Fale com o suporte.', 503);
    const email = String(b.email || '').trim().toLowerCase();
    if (!emailOk(email)) return erro('E-mail inválido.');
    const r = await q('SELECT id FROM users WHERE lower(email) = $1', [email]);
    if (r.rowCount) {
      const cod = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
      await q('DELETE FROM password_resets WHERE user_id = $1', [r.rows[0].id]);
      await q(`INSERT INTO password_resets (id, user_id, code_hash, expires_at) VALUES ($1,$2,$3, now() + interval '15 minutes')`, [crypto.randomUUID(), r.rows[0].id, hashCodigo(cod)]);
      await enviarCodigo(email, cod);
    }
    return ok({ mensagem: 'Se o e-mail tiver conta, o código chega em instantes.' });
  }
  if (acao === 'codigo') {
    const email = String(b.email || '').trim().toLowerCase(), cod = String(b.codigo || '').trim();
    if (!/^\d{6}$/.test(cod)) return erro('O código tem 6 números.');
    const r = await q(`SELECT p.* FROM password_resets p JOIN users u ON u.id = p.user_id WHERE lower(u.email) = $1 AND p.expires_at > now()`, [email]);
    const p = r.rows[0];
    if (!p || p.attempts >= 5) return erro('Código vencido. Peça outro.');
    if (p.code_hash !== hashCodigo(cod)) { await q('UPDATE password_resets SET attempts = attempts + 1 WHERE id = $1', [p.id]); return erro('Código errado.'); }
    const token = await new SignJWT({ r: p.id }).setProtectedHeader({ alg: 'HS256' }).setSubject(p.user_id).setExpirationTime('10m')
      .sign(chave());
    return ok({ token });
  }
  if (acao === 'redefinir') {
    if (!senhaOk(b.nova)) return erro('A senha deve ter de 8 a 72 caracteres.');
    try {
      const { payload } = await jwtVerify(String(b.token || ''), chave(), { algorithms: ['HS256'] });
      const del = await q('DELETE FROM password_resets WHERE id = $1 AND user_id = $2', [payload.r, payload.sub]);
      if (!del.rowCount) return erro('Esse código já foi usado. Peça outro.');
      await q('UPDATE users SET password_hash = $2, session_version = session_version + 1 WHERE id = $1', [payload.sub, await bcrypt.hash(b.nova, 10)]);
      return ok();
    } catch { return erro('O tempo acabou. Peça outro código.'); }
  }

  return erro('Não encontrado', 404);
}
