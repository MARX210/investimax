import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { idSchema, investmentSchema, parseBody } from '@/lib/validation';

type Context = { params: Promise<{ id: string }> };

// PUT: atualiza um investimento do próprio usuário
export async function PUT(req: Request, { params }: Context) {
  try {
    const user = await getSession();
    if (!user) return new NextResponse('Unauthorized', { status: 401 });

    const { id } = await params;
    if (!idSchema.safeParse(id).success) return new NextResponse('Not found', { status: 404 });

    const parsed = await parseBody(req, investmentSchema);
    if ('error' in parsed) return parsed.error;
    const inv = parsed.data;

    const { rows } = await db.query(
      `UPDATE investments
          SET type = $1, amount = $2, yield_rate = $3, yield_period = $4, start_date = $5, maturity_date = $6
        WHERE id = $7 AND user_id = $8
      RETURNING id, type, amount, yield_rate, yield_period, start_date, maturity_date`,
      [inv.type, inv.amount, inv.yieldRate, inv.yieldPeriod, inv.startDate, inv.maturityDate ?? null, id, user.id]
    );

    if (rows.length === 0) return new NextResponse('Not found', { status: 404 });
    return NextResponse.json(rows[0]);
  } catch (error) {
    console.error('[INVESTMENT_PUT]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}

// DELETE: remove um investimento do próprio usuário
export async function DELETE(_req: Request, { params }: Context) {
  try {
    const user = await getSession();
    if (!user) return new NextResponse('Unauthorized', { status: 401 });

    const { id } = await params;
    if (!idSchema.safeParse(id).success) return new NextResponse('Not found', { status: 404 });

    const result = await db.query('DELETE FROM investments WHERE id = $1 AND user_id = $2', [id, user.id]);
    if (result.rowCount === 0) return new NextResponse('Not found', { status: 404 });

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('[INVESTMENT_DELETE]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
