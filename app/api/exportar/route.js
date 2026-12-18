import { usuario } from '@/lib/auth';
import { erro } from '@/lib/http';
import { GET as dados } from '../dados/route';

export const runtime = 'nodejs';

/* LGPD: a pessoa baixa tudo o que o app guarda sobre ela, num arquivo JSON. */
export async function GET() {
  const u = await usuario();
  if (!u) return erro('Entre de novo.', 401);
  const j = await (await dados()).json();
  delete j.lidos; delete j.limpos;
  const nome = `investimax-meus-dados-${new Date().toISOString().slice(0, 10)}.json`;
  return new Response(JSON.stringify({ geradoEm: new Date().toISOString(), ...j }, null, 2), {
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': `attachment; filename="${nome}"`, 'Cache-Control': 'no-store' },
  });
}
