import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/jwt';

/**
 * Protege as páginas no servidor: sem sessão válida, redireciona para /login
 * antes de enviar qualquer HTML. As rotas /api fazem a própria checagem
 * (que também confere no banco se o usuário existe e se a senha não mudou).
 */
export async function middleware(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  const valid = token ? await verifySessionToken(token).catch(() => null) : null;

  if (!valid) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    const res = NextResponse.redirect(url);
    if (token) res.cookies.delete(SESSION_COOKIE);
    return res;
  }
  return NextResponse.next();
}

export const config = {
  runtime: 'nodejs',
  // Tudo, exceto login, API, arquivos do Next e arquivos estáticos.
  matcher: ['/((?!login|api|_next/static|_next/image|favicon.ico|.*\\.[\\w]+$).*)'],
};
