import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { getSession } from '@/lib/auth';
import { idSchema, parseBody, transactionSchema } from '@/lib/validation';

type Context = { params: Promise<{ id: string }> };

// PUT: atualiza uma transação do próprio usuário
export async function PUT(req: Request, { params }: Context) {
  try {
    const user = await getSession();
    if (!user) return new NextResponse('Unauthorized', { status: 401 });

    const { id } = await params;
    if (!idSchema.safeParse(id).success) return new NextResponse('Not found', { status: 404 });

    const parsed = await parseBody(req, transactionSchema);
    if ('error' in parsed) return parsed.error;
    const t = parsed.data;

    const { rows } = await db.query(
      `UPDATE transactions
          SET type = $1, amount = $2, description = $3, category = $4, date = $5, payment_method = $6, is_recurring = $7
        WHERE id = $8 AND user_id = $9
      RETURNING id, type, amount, description, category, date, payment_method, is_recurring`,
      [t.type, t.amount, t.description, t.category, t.date, t.paymentMethod ?? null, t.isRecurring, id, user.id]
    );

    if (rows.length === 0) return new NextResponse('Not found', { status: 404 });
    return NextResponse.json(rows[0]);
  } catch (error) {
    console.error('[TRANSACTION_PUT]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}

// DELETE: remove uma transação do próprio usuário
export async function DELETE(_req: Request, { params }: Context) {
  try {
    const user = await getSession();
    if (!user) return new NextResponse('Unauthorized', { status: 401 });

    const { id } = await params;
    if (!idSchema.safeParse(id).success) return new NextResponse('Not found', { status: 404 });

    const result = await db.query('DELETE FROM transactions WHERE id = $1 AND user_id = $2', [id, user.id]);
    if (result.rowCount === 0) return new NextResponse('Not found', { status: 404 });

    return new NextResponse(null, { status: 204 });
  } catch (error) {
    console.error('[TRANSACTION_DELETE]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
