import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { parseBody, transactionSchema } from '@/lib/validation';

// GET: todas as transações do usuário logado
export async function GET() {
  try {
    const user = await getSession();
    if (!user) return new NextResponse('Unauthorized', { status: 401 });

    const { rows } = await db.query(
      `SELECT id, type, amount, description, category, date, payment_method, is_recurring
         FROM transactions WHERE user_id = $1 ORDER BY date DESC`,
      [user.id]
    );
    return NextResponse.json(rows);
  } catch (error) {
    console.error('[TRANSACTIONS_GET]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}

// POST: nova transação
export async function POST(req: Request) {
  try {
    const user = await getSession();
    if (!user) return new NextResponse('Unauthorized', { status: 401 });

    const parsed = await parseBody(req, transactionSchema);
    if ('error' in parsed) return parsed.error;
    const t = parsed.data;

    const { rows } = await db.query(
      `INSERT INTO transactions (id, user_id, type, amount, description, category, date, payment_method, is_recurring)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING id, type, amount, description, category, date, payment_method, is_recurring`,
      [crypto.randomUUID(), user.id, t.type, t.amount, t.description, t.category, t.date, t.paymentMethod ?? null, t.isRecurring]
    );

    return NextResponse.json(rows[0], { status: 201 });
  } catch (error) {
    console.error('[TRANSACTIONS_POST]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
