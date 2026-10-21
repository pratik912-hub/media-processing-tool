// Server-only SSRF-guarded HTTP(S) fetcher for the HTML Image Extractor.
//
// Used any time we fetch an image URL pasted/extracted by a user. Blocks
// localhost, private/reserved IP ranges, and non-http(s) protocols, and
// re-validates on every redirect hop. To avoid a DNS-rebinding gap between
// "check" and "connect", we resolve the hostname ourselves and connect
// directly to the vetted IP (`servername`/Host header keep TLS SNI and
// cert-hostname checks targeting the real domain).

import { request as httpRequest } from 'http';
import { request as httpsRequest, type RequestOptions } from 'https';
import { lookup as dnsLookup } from 'dns/promises';
import { isIP } from 'net';

export class SecureFetchError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'SecureFetchError';
    this.status = status;
  }
}

const ALLOWED_CONTENT_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/svg+xml',
]);

const BLOCKED_HOSTNAME_SUFFIXES = ['.localhost', '.local', '.internal', '.lan', '.home.arpa'];

const MAX_REDIRECTS = 3;
const DEFAULT_TIMEOUT_MS = 15_000;
const DEFAULT_MAX_BYTES = 20 * 1024 * 1024;

function ipv4ToLong(ip: string): number | null {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => !Number.isInteger(p) || p < 0 || p > 255)) return null;
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function isPrivateIPv4(ip: string): boolean {
  const long = ipv4ToLong(ip);
  if (long === null) return true; // fail closed on anything we can't parse

  const ranges: Array<[string, number]> = [
    ['0.0.0.0', 8],
    ['10.0.0.0', 8],
    ['100.64.0.0', 10],
    ['127.0.0.0', 8],
    ['169.254.0.0', 16],
    ['172.16.0.0', 12],
    ['192.0.0.0', 24],
    ['192.0.2.0', 24],
    ['192.88.99.0', 24],
    ['192.168.0.0', 16],
    ['198.18.0.0', 15],
    ['198.51.100.0', 24],
    ['203.0.113.0', 24],
    ['224.0.0.0', 4],
    ['240.0.0.0', 4],
    ['255.255.255.255', 32],
  ];

  return ranges.some(([base, bits]) => {
    const baseLong = ipv4ToLong(base)!;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (long & mask) === (baseLong & mask);
  });
}

function isPrivateIPv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;

  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);

  const firstGroup = parseInt(lower.split(':')[0] || '0', 16) || 0;
  if ((firstGroup & 0xfe00) === 0xfc00) return true; // fc00::/7 unique local
  if ((firstGroup & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
  return false;
}

interface ValidatedTarget {
  url: URL;
  address: string;
  family: 4 | 6;
}

async function resolveValidatedTarget(rawUrl: string): Promise<ValidatedTarget> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new SecureFetchError('Invalid URL');
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new SecureFetchError('Only http and https URLs are allowed');
  }

  const hostname = url.hostname.toLowerCase();
  if (
    hostname === 'localhost' ||
    hostname === '0.0.0.0' ||
    BLOCKED_HOSTNAME_SUFFIXES.some((suffix) => hostname.endsWith(suffix))
  ) {
    throw new SecureFetchError('This host is not allowed');
  }

  const literalFamily = isIP(hostname);
  if (literalFamily === 4) {
    if (isPrivateIPv4(hostname)) throw new SecureFetchError('Private/internal IP addresses are not allowed');
    return { url, address: hostname, family: 4 };
  }
  if (literalFamily === 6) {
    if (isPrivateIPv6(hostname)) throw new SecureFetchError('Private/internal IP addresses are not allowed');
    return { url, address: hostname, family: 6 };
  }

  let addresses;
  try {
    addresses = await dnsLookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new SecureFetchError('Could not resolve host');
  }
  if (addresses.length === 0) throw new SecureFetchError('Could not resolve host');

  for (const a of addresses) {
    const blocked = a.family === 4 ? isPrivateIPv4(a.address) : isPrivateIPv6(a.address);
    if (blocked) throw new SecureFetchError('Host resolves to a private/internal IP address');
  }

  const chosen = addresses[0];
  return { url, address: chosen.address, family: chosen.family as 4 | 6 };
}

interface RawResponse {
  status: number;
  location?: string;
  contentType?: string;
  body?: Buffer;
}

function performRequest(
  target: ValidatedTarget,
  timeoutMs: number,
  maxBytes: number
): Promise<RawResponse> {
  const { url, address } = target;
  const isHttps = url.protocol === 'https:';

  // Connect straight to the pre-validated IP — never `hostname` — so Node
  // never re-resolves DNS between our check and the actual connection
  // (the gap a DNS-rebinding attack relies on). `servername` keeps TLS SNI
  // and certificate hostname verification targeting the real domain, and
  // the Host header is set explicitly since `host` is now an IP literal.
  const options: RequestOptions = {
    host: address,
    port: url.port ? Number(url.port) : isHttps ? 443 : 80,
    path: `${url.pathname}${url.search}`,
    method: 'GET',
    timeout: timeoutMs,
    headers: {
      Host: url.host,
      'User-Agent': 'media-processing-tool/html-extractor',
      Accept: 'image/*,*/*;q=0.8',
    },
    ...(isHttps ? { servername: url.hostname } : {}),
  };

  return new Promise((resolve, reject) => {
    const req = (isHttps ? httpsRequest : httpRequest)(
      options,
      (res) => {
        const status = res.statusCode || 0;

        if (status >= 300 && status < 400) {
          res.resume();
          resolve({ status, location: res.headers.location });
          return;
        }

        if (status !== 200) {
          res.resume();
          reject(new SecureFetchError(`Upstream responded with status ${status}`, 502));
          return;
        }

        const contentType = Array.isArray(res.headers['content-type'])
          ? res.headers['content-type'][0]
          : res.headers['content-type'];

        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.length;
          if (total > maxBytes) {
            req.destroy();
            reject(new SecureFetchError('Image exceeds maximum allowed size', 413));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          resolve({ status, contentType, body: Buffer.concat(chunks) });
        });
        res.on('error', reject);
      }
    );

    req.on('timeout', () => req.destroy(new SecureFetchError('Request timed out', 504)));
    req.on('error', (err) => {
      reject(err instanceof SecureFetchError ? err : new SecureFetchError(err.message || 'Network error', 502));
    });
    req.end();
  });
}

export interface FetchedImage {
  buffer: Buffer;
  contentType: string;
  finalUrl: string;
}

export async function secureFetchImage(
  rawUrl: string,
  opts: { maxBytes?: number; timeoutMs?: number } = {}
): Promise<FetchedImage> {
  const maxBytes = opts.maxBytes ?? DEFAULT_MAX_BYTES;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  let currentUrl = rawUrl;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    const target = await resolveValidatedTarget(currentUrl);
    const result = await performRequest(target, timeoutMs, maxBytes);

    if (result.status >= 300 && result.status < 400) {
      if (!result.location) throw new SecureFetchError('Redirect without a location header', 502);
      currentUrl = new URL(result.location, currentUrl).toString();
      continue;
    }

    const baseContentType = (result.contentType || 'application/octet-stream').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_CONTENT_TYPES.has(baseContentType)) {
      throw new SecureFetchError(`Unsupported content type: ${baseContentType}`, 415);
    }

    return { buffer: result.body!, contentType: baseContentType, finalUrl: currentUrl };
  }

  throw new SecureFetchError('Too many redirects', 502);
}
