import 'server-only';

import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { db } from './db';

export const RESET_TTL_MS = 15 * 60 * 1000; // 15 minutos
export const RESEND_COOLDOWN_MS = 60 * 1000; // 1 código por minuto
export const MAX_CODE_ATTEMPTS = 5;

let tableReady: Promise<unknown> | null = null;

/** Cria a tabela na primeira vez (bancos antigos não precisam rodar SQL manualmente). */
export function ensureResetTable() {
  tableReady ??= db
    .query(
      `CREATE TABLE IF NOT EXISTS password_resets (
         id         UUID PRIMARY KEY,
         user_id    UUID        NOT NULL,
         code_hash  TEXT        NOT NULL,
         attempts   INTEGER     NOT NULL DEFAULT 0,
         expires_at TIMESTAMPTZ NOT NULL,
         created_at TIMESTAMPTZ NOT NULL DEFAULT now()
       );
       CREATE INDEX IF NOT EXISTS password_resets_user_idx ON password_resets (user_id);`
    )
    .catch((error) => {
      tableReady = null;
      throw error;
    });
  return tableReady;
}

export function generateResetCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error('JWT_SECRET ausente ou curto');
  return s;
}

/** Guarda só o HMAC do código: quem ler o banco não descobre o código. */
export function hashResetCode(userId: string, code: string): string {
  return createHmac('sha256', secret()).update(`${userId}:${code}`).digest('hex');
}

export function resetCodeMatches(userId: string, code: string, storedHash: string): boolean {
  const a = Buffer.from(hashResetCode(userId, code));
  const b = Buffer.from(storedHash || '');
  return a.length === b.length && timingSafeEqual(a, b);
}
