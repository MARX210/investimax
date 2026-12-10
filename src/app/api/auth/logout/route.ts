import { NextResponse } from 'next/server';
import { destroySession } from '@/lib/auth';

// POST (e não GET) para que um simples link ou <img> em outro site não deslogue o usuário.
export async function POST() {
  await destroySession();
  return NextResponse.json({ message: 'Logged out successfully' });
}
