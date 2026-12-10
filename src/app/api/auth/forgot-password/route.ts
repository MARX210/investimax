import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sendResetCodeEmail } from '@/lib/mailer';
import {
  RESEND_COOLDOWN_MS,
  RESET_TTL_MS,
  ensureResetTable,
  generateResetCode,
  hashResetCode,
} from '@/lib/password-reset';
import { clientIp, rateLimit } from '@/lib/rate-limit';
import { forgotPasswordSchema, parseBody } from '@/lib/validation';

// Mesma resposta exista ou não a conta, para ninguém descobrir quais e-mails estão cadastrados.
const GENERIC = { message: 'Se o e-mail estiver cadastrado, você vai receber um código em instantes.' };

export async function POST(req: Request) {
  if (!rateLimit(`forgot:${clientIp(req)}`, 5, 15 * 60 * 1000)) {
    return new NextResponse('Muitas tentativas. Tente novamente em alguns minutos.', { status: 429 });
  }

  const parsed = await parseBody(req, forgotPasswordSchema);
  if ('error' in parsed) return parsed.error;
  const { email } = parsed.data;

  try {
    await ensureResetTable();

    const { rows } = await db.query('SELECT id, name, email FROM users WHERE lower(email) = $1', [email]);
    const user = rows[0];
    if (!user) return NextResponse.json(GENERIC);

    const { rows: recent } = await db.query(
      'SELECT 1 FROM password_resets WHERE user_id = $1 AND created_at > $2',
      [user.id, new Date(Date.now() - RESEND_COOLDOWN_MS)]
    );
    // Pedido repetido em menos de 1 minuto: não envia outro, mas responde igual (a tela já mostra a contagem).
    if (recent.length > 0) return NextResponse.json(GENERIC);

    const code = generateResetCode();
    const resetId = crypto.randomUUID();

    // Só o código mais recente vale.
    await db.query('DELETE FROM password_resets WHERE user_id = $1', [user.id]);
    await db.query(
      'INSERT INTO password_resets (id, user_id, code_hash, expires_at) VALUES ($1, $2, $3, $4)',
      [resetId, user.id, hashResetCode(user.id, code), new Date(Date.now() + RESET_TTL_MS)]
    );

    try {
      await sendResetCodeEmail(user.email, user.name, code);
    } catch (error) {
      await db.query('DELETE FROM password_resets WHERE id = $1', [resetId]);
      console.error('[FORGOT_PASSWORD_MAIL]', error);
      return new NextResponse('Não foi possível enviar o e-mail agora. Tente mais tarde.', { status: 503 });
    }

    return NextResponse.json(GENERIC);
  } catch (error) {
    console.error('[FORGOT_PASSWORD]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
