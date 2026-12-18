import { createHash } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { q, ensureSchema } from './db';

const COOKIE = 'imx_sessao';
const DIAS = 30;
let avisou = false;
export function chave() {
  const s = process.env.JWT_SECRET;
  if (!s) throw new Error('JWT_SECRET ausente');
  if (s.length >= 32) return new TextEncoder().encode(s);
  /* chave antiga mais curta: continua funcionando, mas o ideal é trocar por uma de 64 caracteres na Vercel */
  if (!avisou) { console.warn('JWT_SECRET com menos de 32 caracteres: troque por uma chave mais longa'); avisou = true; }
  return new Uint8Array(createHash('sha256').update(s).digest());
}

export async function criarSessao(user) {
  const token = await new SignJWT({ v: user.session_version ?? 0 })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(String(user.id))
    .setIssuedAt()
    .setExpirationTime(`${DIAS}d`)
    .sign(chave());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: DIAS * 86400,
  });
}

export async function encerrarSessao() {
  (await cookies()).set(COOKIE, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 0 });
}

/* Usuário logado, conferindo no banco (troca de senha ou exclusão invalidam sessões antigas). */
export async function usuario() {
  const t = (await cookies()).get(COOKIE)?.value;
  if (!t) return null;
  try {
    const { payload } = await jwtVerify(t, chave(), { algorithms: ['HS256'] });
    await ensureSchema();
    const r = await q('SELECT id, name, email, email_opt_in, session_version, terms_accepted_at FROM users WHERE id = $1', [payload.sub]);
    const u = r.rows[0];
    if (!u || (u.session_version ?? 0) !== (payload.v ?? 0)) return null;
    return u;
  } catch {
    return null;
  }
}
