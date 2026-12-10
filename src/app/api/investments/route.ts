import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { investmentSchema, parseBody } from '@/lib/validation';

// GET: todos os investimentos do usuário logado
export async function GET() {
  try {
    const user = await getSession();
    if (!user) return new NextResponse('Unauthorized', { status: 401 });

    const { rows } = await db.query(
      `SELECT id, type, amount, yield_rate, yield_period, start_date, maturity_date
         FROM investments WHERE user_id = $1 ORDER BY start_date DESC`,
      [user.id]
    );
    return NextResponse.json(rows);
  } catch (error) {
    console.error('[INVESTMENTS_GET]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}

// POST: novo investimento
export async function POST(req: Request) {
  try {
    const user = await getSession();
    if (!user) return new NextResponse('Unauthorized', { status: 401 });

    const parsed = await parseBody(req, investmentSchema);
    if ('error' in parsed) return parsed.error;
    const inv = parsed.data;

    const { rows } = await db.query(
      `INSERT INTO investments (id, user_id, type, amount, yield_rate, yield_period, start_date, maturity_date)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING id, type, amount, yield_rate, yield_period, start_date, maturity_date`,
      [crypto.randomUUID(), user.id, inv.type, inv.amount, inv.yieldRate, inv.yieldPeriod, inv.startDate, inv.maturityDate ?? null]
    );

    return NextResponse.json(rows[0], { status: 201 });
  } catch (error) {
    console.error('[INVESTMENTS_POST]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
