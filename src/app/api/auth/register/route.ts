import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { db } from '@/lib/db';
import { clientIp, rateLimit } from '@/lib/rate-limit';
import { parseBody, registerSchema } from '@/lib/validation';

export async function POST(req: Request) {
  if (!rateLimit(`register:${clientIp(req)}`, 5, 60 * 60 * 1000)) {
    return new NextResponse('Muitas tentativas. Tente novamente mais tarde.', { status: 429 });
  }

  const parsed = await parseBody(req, registerSchema);
  if ('error' in parsed) return parsed.error;
  const { name, email, password } = parsed.data;

  try {
    const { rows: existing } = await db.query('SELECT 1 FROM users WHERE lower(email) = $1', [email]);
    if (existing.length > 0) {
      return new NextResponse('Este e-mail já está cadastrado', { status: 409 });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const { rows } = await db.query(
      'INSERT INTO users (id, name, email, password_hash) VALUES ($1, $2, $3, $4) RETURNING id, name, email',
      [crypto.randomUUID(), name, email, passwordHash]
    );

    return NextResponse.json(rows[0], { status: 201 });
  } catch (error) {
    if ((error as { code?: string }).code === '23505') {
      return new NextResponse('Este e-mail já está cadastrado', { status: 409 });
    }
    console.error('[REGISTER_POST]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
