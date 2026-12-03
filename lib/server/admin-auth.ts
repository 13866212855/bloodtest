import crypto from 'node:crypto';
import type { NextRequest } from 'next/server';

const DEFAULT_ADMIN_SALT = 'qingtang_admin_v1_salt';
const DEFAULT_ADMIN_HASH_HEX =
  'dae599337641f803d983fb11d1bfcbb4ff3f69f16ef0c5ae14e7bc0fe41236fd';

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

declare global {
  var __qingtangAdminSessionSecret: string | undefined;
}

function getSessionSecret(): string {
  const envSecret = process.env.ADMIN_SESSION_SECRET?.trim();
  if (envSecret && envSecret.length >= 16) {
    return envSecret;
  }
  if (!globalThis.__qingtangAdminSessionSecret) {
    globalThis.__qingtangAdminSessionSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalThis.__qingtangAdminSessionSecret;
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyAdminCredentials(username: string, password: string): boolean {
  const expectedUser = process.env.ADMIN_USERNAME?.trim() || 'admin';
  if (!safeEqualStrings(username.trim(), expectedUser)) {
    return false;
  }

  const envPass = process.env.ADMIN_PASSWORD;
  if (envPass && envPass.length > 0) {
    return safeEqualStrings(password, envPass);
  }

  const derived = crypto.scryptSync(password, DEFAULT_ADMIN_SALT, 32);
  const expectedBuf = Buffer.from(DEFAULT_ADMIN_HASH_HEX, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function signAdminToken(username: string): { token: string; expiresAtMs: number } {
  const expiresAtMs = Date.now() + TOKEN_TTL_MS;
  const payloadObj = {
    sub: username,
    role: 'admin',
    exp: expiresAtMs,
    nonce: crypto.randomBytes(8).toString('hex'),
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  return {
    token: `${payloadB64}.${sig}`,
    expiresAtMs,
  };
}

export function verifyAdminTokenString(token: string | null | undefined): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return false;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(payloadB64)
    .digest('base64url');
  if (!safeEqualStrings(sigB64, expectedSig)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    ) as { role?: string; exp?: number };
    if (parsed.role !== 'admin') return false;
    if (typeof parsed.exp !== 'number' || parsed.exp < Date.now()) return false;
    return true;
  } catch {
    return false;
  }
}

export function verifyAdminBearerToken(req: NextRequest): boolean {
  const authHeader = req.headers.get('authorization');
  if (!authHeader) return false;
  const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  if (!match) return false;
  return verifyAdminTokenString(match[1]);
}
