import 'server-only';

import { createHash } from 'node:crypto';
import { cookies } from 'next/headers';
import { db } from './db';
import { SESSION_COOKIE, SESSION_MAX_AGE, signSessionToken, verifySessionToken } from './jwt';
import type { User } from './types';

/** Impressão digital curta do hash da senha. Trocar a senha invalida todas as sessões antigas. */
export function passwordFingerprint(passwordHash: string): string {
  return createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);
}

export async function createSession(userId: string, passwordHash: string): Promise<void> {
  const token = await signSessionToken({ sub: userId, pwv: passwordFingerprint(passwordHash) });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE,
    path: '/',
  });
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

/**
 * Retorna o usuário logado ou null.
 * Além da assinatura do JWT, confere no banco se o usuário ainda existe
 * e se a senha não mudou desde a emissão do token.
 */
export async function getSession(): Promise<User | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;

  const claims = await verifySessionToken(token);
  if (!claims) return null;

  const { rows } = await db.query(
    'SELECT id, name, email, password_hash FROM users WHERE id = $1',
    [claims.sub]
  );
  const row = rows[0];
  if (!row || passwordFingerprint(row.password_hash) !== claims.pwv) return null;

  return { id: row.id, name: row.name, email: row.email };
}
