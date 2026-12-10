import { NextResponse, after } from 'next/server';
import { sendPasswordChangedEmail } from '@/lib/mailer';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { createSession, getSession } from '@/lib/auth';
import { rateLimit } from '@/lib/rate-limit';
import { changePasswordSchema, parseBody } from '@/lib/validation';

export async function POST(req: Request) {
  try {
    const user = await getSession();
    if (!user) return new NextResponse('Unauthorized', { status: 401 });

    if (!rateLimit(`password:${user.id}`, 5, 15 * 60 * 1000)) {
      return new NextResponse('Muitas tentativas. Tente novamente em alguns minutos.', { status: 429 });
    }

    const parsed = await parseBody(req, changePasswordSchema);
    if ('error' in parsed) return parsed.error;
    const { currentPassword, newPassword } = parsed.data;

    const { rows } = await db.query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
    if (rows.length === 0) return new NextResponse('User not found', { status: 404 });

    if (!(await bcrypt.compare(currentPassword, rows[0].password_hash))) {
      return new NextResponse('Senha atual incorreta', { status: 400 });
    }

    const newHash = await bcrypt.hash(newPassword, 12);
    await db.query('UPDATE users SET password_hash = $1 WHERE id = $2', [newHash, user.id]);

    // Sessões antigas (outros aparelhos) deixam de valer; esta recebe um token novo.
    await createSession(user.id, newHash);

    after(() =>
      sendPasswordChangedEmail(user.email, user.name).catch((error) =>
        console.error('[PASSWORD_CHANGED_MAIL]', error)
      )
    );

    return NextResponse.json({ message: 'Password updated' });
  } catch (error) {
    console.error('[PROFILE_PASSWORD_POST]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
