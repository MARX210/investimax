import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { SESSION_COOKIE } from '@/lib/jwt';

export async function GET() {
  try {
    const user = await getSession();
    if (!user) {
      const res = new NextResponse('Unauthorized', { status: 401 });
      // Remove cookie inválido/expirado para o middleware não deixar passar de novo.
      res.cookies.delete(SESSION_COOKIE);
      return res;
    }
    return NextResponse.json(user);
  } catch (error) {
    console.error('[SESSION_GET]', error);
    return new NextResponse('Internal Server Error', { status: 500 });
  }
}
