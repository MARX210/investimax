import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db, withTransaction } from '@/lib/db';
import { destroySession, getSession } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';
import { ensureResetTable } from '@/lib/password-reset';
import { deleteAccountSchema, parseBody } from '@/lib/validation';

export async function DELETE(req: Request) {
  try {
    const user = await getSession();
    if (!user) return new NextResponse('Unauthorized', { status: 401 });

    if (!rateLimit(`delete:${user.id}`, 5, 15 * 60 * 1000)) {
      return new NextResponse('Muitas tentativas. Tente novamente em alguns minutos.', { status: 429 });
    }

    const parsed = await parseBody(req, deleteAccountSchema);
    if ('error' in parsed) return parsed.error;

    const { rows } = await db.query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
    if (rows.length === 0 || !(await bcrypt.compare(parsed.data.password, rows[0].password_hash))) {
      return new NextResponse('Senha incorreta', { status: 400 });
    }

    await ensureResetTable();
    // Tudo numa transação: se algo falhar, nenhum dado fica pela metade.
    await withTransaction(async (client) => {
      await client.query('DELETE FROM transactions WHERE user_id = $1', [user.id]);
      await client.query('DELETE FROM investments WHERE user_id = $1', [user.id]);
      await client.query('DELETE FROM password_resets WHERE user_id = $1', [user.id]);
      await client.query('DELETE FROM users WHERE id = $1', [user.id]);
    });

    await destroySession();
    return NextResponse.json({ message: 'Account deleted' });
  } catch (error) {
    console.error('[PROFILE_DELETE]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
