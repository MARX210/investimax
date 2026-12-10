import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { signResetToken } from '@/lib/jwt';
import { MAX_CODE_ATTEMPTS, ensureResetTable, resetCodeMatches } from '@/lib/password-reset';
import { clientIp, rateLimit } from '@/lib/rate-limit';
import { parseBody, verifyResetCodeSchema } from '@/lib/validation';

const INVALID = 'Código inválido ou expirado. Peça um novo código.';

export async function POST(req: Request) {
  if (!rateLimit(`verify-code:${clientIp(req)}`, 15, 15 * 60 * 1000)) {
    return new NextResponse('Muitas tentativas. Tente novamente em alguns minutos.', { status: 429 });
  }

  const parsed = await parseBody(req, verifyResetCodeSchema);
  if ('error' in parsed) return parsed.error;
  const { email, code } = parsed.data;

  try {
    await ensureResetTable();

    const { rows } = await db.query(
      `SELECT r.id, r.user_id, r.code_hash, r.attempts, r.expires_at
         FROM password_resets r JOIN users u ON u.id = r.user_id
        WHERE lower(u.email) = $1
        ORDER BY r.created_at DESC LIMIT 1`,
      [email]
    );
    const reset = rows[0];

    if (!reset || new Date(reset.expires_at).getTime() < Date.now()) {
      return new NextResponse(INVALID, { status: 400 });
    }
    if (reset.attempts >= MAX_CODE_ATTEMPTS) {
      await db.query('DELETE FROM password_resets WHERE id = $1', [reset.id]);
      return new NextResponse('Muitas tentativas erradas. Peça um novo código.', { status: 400 });
    }

    if (!resetCodeMatches(reset.user_id, code, reset.code_hash)) {
      await db.query('UPDATE password_resets SET attempts = attempts + 1 WHERE id = $1', [reset.id]);
      const left = MAX_CODE_ATTEMPTS - reset.attempts - 1;
      return new NextResponse(
        left > 0 ? `Código incorreto. Restam ${left} tentativa${left === 1 ? '' : 's'}.` : 'Muitas tentativas erradas. Peça um novo código.',
        { status: 400 }
      );
    }

    const resetToken = await signResetToken(reset.user_id, reset.id);
    return NextResponse.json({ resetToken });
  } catch (error) {
    console.error('[VERIFY_RESET_CODE]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
