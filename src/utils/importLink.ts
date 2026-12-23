import type { AppData } from '../types';
import { normalizeToV2 } from './storage';

function base64UrlToBytes(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

async function gunzipBytes(bytes: Uint8Array): Promise<string> {
  const ds = new DecompressionStream('gzip');
  const writer = ds.writable.getWriter();
  await writer.write(bytes as unknown as BufferSource);
  await writer.close();
  const res = new Response(ds.readable);
  return res.text();
}

/**
 * Decodes a private 1-tap import payload from URL hash:
 * - `#importgz=<base64url(gzip(json))>` (compact gzip)
 * - `#import=<base64url(utf8(json))>` (plain utf8 fallback)
 */
export async function decodeImportFromHash(hash: string): Promise<AppData | null> {
  try {
    if (!hash) return null;
    const gzMatch = hash.match(/importgz=([A-Za-z0-9\-_]+)/);
    if (gzMatch) {
      const bytes = base64UrlToBytes(gzMatch[1]);
      const jsonText = await gunzipBytes(bytes);
      return normalizeToV2(JSON.parse(jsonText));
    }
    const plainMatch = hash.match(/import=([A-Za-z0-9\-_]+)/);
    if (plainMatch) {
      const bytes = base64UrlToBytes(plainMatch[1]);
      const jsonText = new TextDecoder().decode(bytes);
      return normalizeToV2(JSON.parse(jsonText));
    }
    return null;
  } catch (err) {
    console.error('Failed decoding import link:', err);
    return null;
  }
}
