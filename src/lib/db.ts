import 'server-only';

import { Pool, type PoolClient } from 'pg';

// Reaproveita o pool entre invocações (importante em ambiente serverless).
let pool: Pool | undefined;

function sslConfig(connectionString: string) {
  const isLocal = /@(localhost|127\.0\.0\.1)(:|\/)/.test(connectionString);
  if (isLocal || process.env.DATABASE_SSL === 'disable') return false;
  // Verifica o certificado do servidor por padrão (protege contra interceptação).
  // Só use DATABASE_SSL=no-verify se o provedor usar certificado próprio e você souber o risco.
  if (process.env.DATABASE_SSL === 'no-verify') return { rejectUnauthorized: false };
  return { rejectUnauthorized: true };
}

function getPool(): Pool {
  if (!pool) {
    const connectionString = process.env.POSTGRES_URL;
    if (!connectionString) {
      throw new Error('POSTGRES_URL environment variable is not set');
    }
    pool = new Pool({
      connectionString,
      ssl: sslConfig(connectionString),
      max: 5,
    });
  }
  return pool;
}

export const db = {
  query: (text: string, params?: unknown[]) => getPool().query(text, params),
};

/** Executa várias consultas numa transação: ou tudo é gravado, ou nada. */
export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
