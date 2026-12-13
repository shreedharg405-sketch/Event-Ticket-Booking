import QRCode from 'qrcode';
import type { AuthPayload, UserRole } from './types';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex: string): Uint8Array | null {
  if (hex.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(hex)) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(input: string): Uint8Array {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(padLen);
  const binary = atob(padded);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function randomHex(byteLength = 8): string {
  const bytes = new Uint8Array(byteLength);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

export function randomSixDigitCode(): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return String(100000 + (buf[0] % 900000));
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return bytesToHex(new Uint8Array(sig));
}

export function safeHexEqual(a: string, b: string): boolean {
  const bytesA = hexToBytes(a);
  const bytesB = hexToBytes(b);
  if (!bytesA || !bytesB || bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i += 1) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

const PBKDF2_ITERATIONS = 10_000;

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    key,
    256
  );
  return `pbkdf2_sha256$${PBKDF2_ITERATIONS}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  const salt = hexToBytes(parts[2]);
  if (!salt || !Number.isInteger(iterations) || iterations < 1000) return false;

  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    256
  );
  return safeHexEqual(bytesToHex(new Uint8Array(bits)), parts[3]);
}

export async function signJwt(
  payload: { userId: number; email: string; role: UserRole },
  secret: string,
  expiresInSeconds = 7 * 24 * 60 * 60
): Promise<string> {
  const headerPart = bytesToBase64Url(
    encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }))
  );
  const fullPayload: AuthPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + expiresInSeconds
  };
  const payloadPart = bytesToBase64Url(encoder.encode(JSON.stringify(fullPayload)));
  const unsigned = `${headerPart}.${payloadPart}`;
  const sigHex = await hmacSha256Hex(secret, unsigned);
  const sigBytes = hexToBytes(sigHex)!;
  return `${unsigned}.${bytesToBase64Url(sigBytes)}`;
}

export async function verifyJwt(token: string, secret: string): Promise<AuthPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerPart, payloadPart, sigPart] = parts;
  const expectedHex = await hmacSha256Hex(secret, `${headerPart}.${payloadPart}`);
  let sigBytes: Uint8Array;
  try {
    sigBytes = base64UrlToBytes(sigPart);
  } catch {
    return null;
  }
  if (!safeHexEqual(expectedHex, bytesToHex(sigBytes))) return null;

  try {
    const parsed = JSON.parse(decoder.decode(base64UrlToBytes(payloadPart))) as Partial<AuthPayload>;
    if (
      typeof parsed.userId !== 'number' ||
      typeof parsed.email !== 'string' ||
      typeof parsed.role !== 'string' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed as AuthPayload;
  } catch {
    return null;
  }
}

export async function signQrToken(
  input: { ticketCode: string; eventId: number; nonce: string },
  secret: string
): Promise<string> {
  const encodedPayload = bytesToBase64Url(
    encoder.encode(
      JSON.stringify({
        c: input.ticketCode,
        e: input.eventId,
        n: input.nonce
      })
    )
  );
  const sig = await hmacSha256Hex(secret, encodedPayload);
  return `ep1.${encodedPayload}.${sig}`;
}

export async function verifyQrToken(
  rawToken: string,
  secret: string
): Promise<{ ticketCode: string; eventId: number; nonce: string; tokenHash: string } | null> {
  if (typeof rawToken !== 'string') return null;
  const trimmed = rawToken.trim();
  const parts = trimmed.split('.');
  if (parts.length !== 3 || parts[0] !== 'ep1') return null;

  const [, encodedPayload, signature] = parts;
  if (!encodedPayload || !signature) return null;

  const expectedSig = await hmacSha256Hex(secret, encodedPayload);
  if (!safeHexEqual(expectedSig, signature)) return null;

  try {
    const jsonStr = decoder.decode(base64UrlToBytes(encodedPayload));
    const parsed = JSON.parse(jsonStr) as { c?: unknown; e?: unknown; n?: unknown };
    if (
      typeof parsed.c !== 'string' ||
      typeof parsed.e !== 'number' ||
      typeof parsed.n !== 'string' ||
      !parsed.c.trim()
    ) {
      return null;
    }
    return {
      ticketCode: parsed.c.trim(),
      eventId: parsed.e,
      nonce: parsed.n,
      tokenHash: await sha256Hex(trimmed)
    };
  } catch {
    return null;
  }
}

export async function generateQrDataUrl(text: string): Promise<string> {
  const svg = await QRCode.toString(text, {
    type: 'svg',
    width: 240,
    margin: 1,
    color: {
      dark: '#26364A',
      light: '#FFFFFF'
    }
  });
  const utf8Bytes = encoder.encode(svg);
  let binary = '';
  for (let i = 0; i < utf8Bytes.length; i += 1) {
    binary += String.fromCharCode(utf8Bytes[i]);
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`;
}

