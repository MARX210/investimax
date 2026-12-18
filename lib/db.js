import pg from 'pg';

const url = process.env.POSTGRES_URL || process.env.DATABASE_URL;
const g = globalThis;
export const pool = g.__imxPool ?? (g.__imxPool = new pg.Pool({
  connectionString: url,
  ssl: url && !url.includes('localhost') ? { rejectUnauthorized: false } : undefined,
  max: 5,
}));

export const q = (text, params) => pool.query(text, params);

/*
 * Migração ADITIVA: só cria o que falta. Nunca apaga nem muda dado que já existe,
 * então as contas e lançamentos antigos continuam funcionando.
 */
const MIGRACAO = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, name VARCHAR(100) NOT NULL, email VARCHAR(254) NOT NULL,
  password_hash VARCHAR(255) NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE users ADD COLUMN IF NOT EXISTS terms_accepted_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS email_opt_in BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS session_version INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL, amount NUMERIC(14,2) NOT NULL,
  description TEXT NOT NULL, category TEXT NOT NULL, date TIMESTAMPTZ NOT NULL,
  payment_method TEXT, is_recurring BOOLEAN NOT NULL DEFAULT false, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS card_id TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS recurring_id TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS installment_group TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS installment_no INTEGER;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS installment_total INTEGER;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS invoice_card_id TEXT;
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS invoice_due_month TEXT;
CREATE INDEX IF NOT EXISTS transactions_user_date_idx ON transactions (user_id, date DESC);

CREATE TABLE IF NOT EXISTS investments (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL, amount NUMERIC(14,2) NOT NULL,
  yield_rate NUMERIC(10,4) NOT NULL, start_date TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE investments ADD COLUMN IF NOT EXISTS yield_period TEXT NOT NULL DEFAULT 'annual';
ALTER TABLE investments ADD COLUMN IF NOT EXISTS maturity_date TIMESTAMPTZ;
ALTER TABLE investments ADD COLUMN IF NOT EXISTS name TEXT;

CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, bank TEXT NOT NULL, nickname TEXT NOT NULL,
  credit_limit NUMERIC(14,2) NOT NULL DEFAULT 0, due_day INTEGER NOT NULL, close_mode TEXT NOT NULL DEFAULT 'antes',
  close_days INTEGER NOT NULL DEFAULT 10, close_day INTEGER NOT NULL DEFAULT 1, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS cards_user_idx ON cards (user_id);

CREATE TABLE IF NOT EXISTS recurring (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, type TEXT NOT NULL, description TEXT NOT NULL, category TEXT NOT NULL,
  payment_method TEXT, day INTEGER NOT NULL, base_amount NUMERIC(14,2) NOT NULL, varies BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS recurring_user_idx ON recurring (user_id);

CREATE TABLE IF NOT EXISTS budgets (
  user_id TEXT NOT NULL, category TEXT NOT NULL, amount NUMERIC(14,2) NOT NULL, PRIMARY KEY (user_id, category));

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT NOT NULL, target NUMERIC(14,2) NOT NULL,
  saved NUMERIC(14,2) NOT NULL DEFAULT 0, deadline TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS goals_user_idx ON goals (user_id);

CREATE TABLE IF NOT EXISTS notification_state (
  user_id TEXT NOT NULL, key TEXT NOT NULL, state TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, key));

CREATE TABLE IF NOT EXISTS privacy_requests (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'aberto', created_at TIMESTAMPTZ NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS password_resets (
  id UUID PRIMARY KEY, user_id TEXT NOT NULL, code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now());

CREATE TABLE IF NOT EXISTS login_attempts (
  email TEXT NOT NULL, at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS login_attempts_idx ON login_attempts (email, at);
`;

let pronto;
export function ensureSchema() {
  pronto ??= (async () => {
    const c = await pool.connect();
    try {
      await c.query('SELECT pg_advisory_lock(424242)');
      await c.query(MIGRACAO);
      /* password_resets antiga tinha user_id UUID; usuários antigos têm id em texto */
      await c.query(`DO $$ BEGIN
        IF (SELECT data_type FROM information_schema.columns WHERE table_name='password_resets' AND column_name='user_id')='uuid'
        THEN ALTER TABLE password_resets ALTER COLUMN user_id TYPE TEXT USING user_id::text; END IF; END $$;`);
    } finally {
      await c.query('SELECT pg_advisory_unlock(424242)').catch(() => {});
      c.release();
    }
  })().catch((e) => { pronto = undefined; throw e; });
  return pronto;
}
