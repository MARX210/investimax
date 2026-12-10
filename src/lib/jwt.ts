// Funções de JWT compatíveis com o runtime Edge (usadas também no middleware).
import * as jose from 'jose';

export const SESSION_COOKIE = 'session';
export const SESSION_MAX_AGE = 60 * 60 * 2; // 2 horas

const ISSUER = 'urn:investimax:issuer';
const AUDIENCE = 'urn:investimax:audience';

export type SessionClaims = {
  sub: string;
  /** Impressão digital do hash da senha: muda quando a senha muda e invalida tokens antigos. */
  pwv: string;
};

function getSecret(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    // Sem valor reserva: um segredo conhecido permitiria forjar sessões.
    throw new Error('JWT_SECRET ausente ou com menos de 32 caracteres. Configure a variável de ambiente.');
  }
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(claims: SessionClaims): Promise<string> {
  return new jose.SignJWT({ pwv: claims.pwv })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setExpirationTime(`${SESSION_MAX_AGE}s`)
    .sign(getSecret());
}

export async function verifySessionToken(token: string): Promise<SessionClaims | null> {
  try {
    const { payload } = await jose.jwtVerify(token, getSecret(), {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    });
    if (typeof payload.sub !== 'string' || typeof payload.pwv !== 'string') return null;
    return { sub: payload.sub, pwv: payload.pwv };
  } catch {
    return null;
  }
}

// ── Token de redefinição de senha (curto, só serve para a rota reset-password) ──
const RESET_AUDIENCE = 'urn:investimax:password-reset';

export async function signResetToken(userId: string, resetId: string): Promise<string> {
  return new jose.SignJWT({ rid: resetId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuedAt()
    .setIssuer(ISSUER)
    .setAudience(RESET_AUDIENCE)
    .setExpirationTime('15m')
    .sign(getSecret());
}

export async function verifyResetToken(token: string): Promise<{ userId: string; resetId: string } | null> {
  try {
    const { payload } = await jose.jwtVerify(token, getSecret(), {
      issuer: ISSUER,
      audience: RESET_AUDIENCE,
      algorithms: ['HS256'],
    });
    if (typeof payload.sub !== 'string' || typeof payload.rid !== 'string') return null;
    return { userId: payload.sub, resetId: payload.rid };
  } catch {
    return null;
  }
}
