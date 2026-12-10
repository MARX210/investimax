-- InvestiMax — estrutura do banco (PostgreSQL)
-- Para um banco novo: psql "$POSTGRES_URL" -f db/schema.sql

CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(254) NOT NULL,
  password_hash TEXT         NOT NULL,
  created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- E-mail único sem diferenciar maiúsculas/minúsculas.
CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_idx ON users (lower(email));

CREATE TABLE IF NOT EXISTS transactions (
  id             UUID PRIMARY KEY,
  user_id        UUID          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type           VARCHAR(10)   NOT NULL CHECK (type IN ('income', 'expense')),
  amount         NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  description    VARCHAR(200)  NOT NULL,
  category       VARCHAR(60)   NOT NULL,
  date           TIMESTAMPTZ   NOT NULL,
  payment_method VARCHAR(10)   CHECK (payment_method IN ('credit', 'debit', 'pix', 'cash', 'other')),
  is_recurring   BOOLEAN       NOT NULL DEFAULT false,
  created_at     TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS transactions_user_date_idx ON transactions (user_id, date DESC);

CREATE TABLE IF NOT EXISTS investments (
  id            UUID PRIMARY KEY,
  user_id       UUID          NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type          VARCHAR(60)   NOT NULL,
  amount        NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  yield_rate    NUMERIC(8,4)  NOT NULL,
  yield_period  VARCHAR(10)   NOT NULL CHECK (yield_period IN ('annual', 'monthly')),
  start_date    TIMESTAMPTZ   NOT NULL,
  maturity_date TIMESTAMPTZ,
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS investments_user_start_idx ON investments (user_id, start_date DESC);

-- Códigos de "esqueci minha senha" (o app também cria esta tabela sozinho no primeiro uso)
CREATE TABLE IF NOT EXISTS password_resets (
  id         UUID PRIMARY KEY,
  user_id    UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash  TEXT        NOT NULL,
  attempts   INTEGER     NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS password_resets_user_idx ON password_resets (user_id);
