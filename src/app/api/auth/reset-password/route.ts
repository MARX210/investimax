import { NextResponse, after } from 'next/server';
import bcrypt from 'bcryptjs';
import { withTransaction } from '@/lib/db';
import { verifyResetToken } from '@/lib/jwt';
import { sendPasswordChangedEmail } from '@/lib/mailer';
import { ensureResetTable } from '@/lib/password-reset';
import { clientIp, rateLimit } from '@/lib/rate-limit';
import { parseBody, resetPasswordSchema } from '@/lib/validation';

export async function POST(req: Request) {
  if (!rateLimit(`reset:${clientIp(req)}`, 10, 15 * 60 * 1000)) {
    return new NextResponse('Muitas tentativas. Tente novamente em alguns minutos.', { status: 429 });
  }

  const parsed = await parseBody(req, resetPasswordSchema);
  if ('error' in parsed) return parsed.error;
  const { resetToken, newPassword } = parsed.data;

  const claims = await verifyResetToken(resetToken);
  if (!claims) {
    return new NextResponse('O tempo para trocar a senha acabou. Peça um novo código.', { status: 400 });
  }

  try {
    await ensureResetTable();
    const newHash = await bcrypt.hash(newPassword, 12);

    // Consome o pedido (uso único) e troca a senha na mesma transação.
    const user = await withTransaction(async (client) => {
      const used = await client.query(
        'DELETE FROM password_resets WHERE id = $1 AND user_id = $2 AND expires_at > now() RETURNING id',
        [claims.resetId, claims.userId]
      );
      if (used.rowCount === 0) return null;
      const { rows } = await client.query(
        'UPDATE users SET password_hash = $1 WHERE id = $2 RETURNING name, email',
        [newHash, claims.userId]
      );
      return rows[0] ?? null;
    });

    if (!user) {
      return new NextResponse('Este código já foi usado ou expirou. Peça um novo código.', { status: 400 });
    }

    // Aviso por e-mail; se falhar, a senha já foi trocada mesmo assim.
    after(() =>
      sendPasswordChangedEmail(user.email, user.name).catch((error) =>
        console.error('[RESET_PASSWORD_MAIL]', error)
      )
    );

    return NextResponse.json({ message: 'Senha redefinida. Faça login com a nova senha.' });
  } catch (error) {
    console.error('[RESET_PASSWORD]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
