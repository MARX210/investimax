import { NextResponse } from 'next/server';

export const ok = (data = { ok: true }, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
export const erro = (mensagem, status = 400) => ok({ erro: mensagem }, status);

/* Bloqueia pedidos que mudam dados vindos de outro site (CSRF). */
export function origemOk(req) {
  const o = req.headers.get('origin');
  if (!o) return true;
  try {
    return new URL(o).host === req.headers.get('host');
  } catch {
    return false;
  }
}

export async function corpo(req) {
  try {
    const t = await req.text();
    if (t.length > 200_000) return null;
    return JSON.parse(t || '{}');
  } catch {
    return null;
  }
}

/* validações simples e explícitas */
export const texto = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.trim().length <= max;
export const numero = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
export const dataISO = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
export const mesISO = (v) => typeof v === 'string' && /^\d{4}-\d{2}$/.test(v);
export const idOk = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(v);
export const emailOk = (v) => typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
