import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { createSession } from '@/lib/auth';
import { clientIp, rateLimit } from '@/lib/rate-limit';
import { loginSchema, parseBody } from '@/lib/validation';

// Hash fictício: mantém o tempo de resposta igual quando o e-mail não existe.
const DUMMY_HASH = '$2a$12$IJeOf/hxdTSilU2osI4kaebRxULNMfJQCCFwk1UMJz9RsQPfqZOyq';

export async function POST(req: Request) {
  if (!rateLimit(`login:${clientIp(req)}`, 10, 15 * 60 * 1000)) {
    return new NextResponse('Muitas tentativas. Tente novamente em alguns minutos.', { status: 429 });
  }

  const parsed = await parseBody(req, loginSchema);
  if ('error' in parsed) return parsed.error;
  const { email, password } = parsed.data;

  try {
    const { rows } = await db.query(
      'SELECT id, name, email, password_hash FROM users WHERE lower(email) = $1',
      [email]
    );
    const user = rows[0];
    const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH);

    if (!user || !ok) {
      return new NextResponse('E-mail ou senha inválidos', { status: 401 });
    }

    await createSession(user.id, user.password_hash);
    return NextResponse.json({ id: user.id, name: user.name, email: user.email });
  } catch (error) {
    console.error('[LOGIN_POST]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
