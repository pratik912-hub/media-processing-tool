// Browser-only HTML parsing for the HTML Image Extractor. Relies on
// `DOMParser`, so only ever import this from client components.
//
// `DOMParser.parseFromString` builds a *detached* Document — it never runs
// <script> tags and never triggers the browser to fetch <img>/<source>
// resources, so this is a safe way to inspect untrusted, pasted HTML
// without ever executing or rendering it.

export type UrlSource = 'img-src' | 'img-srcset' | 'source-srcset' | 'css-background-image' | 'css-background';

export interface ExtractionOptions {
  imgSrc: boolean;
  imgSrcset: boolean;
  sourceSrcset: boolean;
  cssBackgroundImage: boolean;
  cssBackground: boolean;
  all: boolean;
}

export interface RawExtractedUrl {
  raw: string;
  source: UrlSource;
}

function parseSrcset(srcset: string): string[] {
  // Each candidate is "<url> [descriptor]" (e.g. "img.jpg 400w" / "img.jpg 2x");
  // we only want the URL, never the width/pixel-density descriptor.
  return srcset
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => part.split(/\s+/)[0])
    .filter(Boolean);
}

function extractCssUrls(value: string): string[] {
  const urls: string[] = [];
  const re = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(value))) {
    urls.push(match[2].trim());
  }
  return urls;
}

function parseInlineStyle(style: string): Array<{ property: string; value: string }> {
  return style
    .split(';')
    .map((declaration) => declaration.trim())
    .filter(Boolean)
    .map((declaration) => {
      const idx = declaration.indexOf(':');
      if (idx === -1) return { property: declaration.toLowerCase(), value: '' };
      return {
        property: declaration.slice(0, idx).trim().toLowerCase(),
        value: declaration.slice(idx + 1).trim(),
      };
    });
}

export function extractUrlsFromHtml(html: string, options: ExtractionOptions): RawExtractedUrl[] {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const results: RawExtractedUrl[] = [];
  const wants = (key: keyof Omit<ExtractionOptions, 'all'>) => options.all || options[key];

  if (wants('imgSrc')) {
    doc.querySelectorAll('img[src]').forEach((el) => {
      const src = el.getAttribute('src');
      if (src && src.trim()) results.push({ raw: src.trim(), source: 'img-src' });
    });
  }

  if (wants('imgSrcset')) {
    doc.querySelectorAll('img[srcset]').forEach((el) => {
      parseSrcset(el.getAttribute('srcset') || '').forEach((raw) => results.push({ raw, source: 'img-srcset' }));
    });
  }

  if (wants('sourceSrcset')) {
    doc.querySelectorAll('source[srcset]').forEach((el) => {
      parseSrcset(el.getAttribute('srcset') || '').forEach((raw) => results.push({ raw, source: 'source-srcset' }));
    });
  }

  if (wants('cssBackgroundImage') || wants('cssBackground')) {
    doc.querySelectorAll('[style]').forEach((el) => {
      const declarations = parseInlineStyle(el.getAttribute('style') || '');
      declarations.forEach(({ property, value }) => {
        if (property === 'background-image' && wants('cssBackgroundImage')) {
          extractCssUrls(value).forEach((raw) => results.push({ raw, source: 'css-background-image' }));
        }
        if (property === 'background' && wants('cssBackground')) {
          extractCssUrls(value).forEach((raw) => results.push({ raw, source: 'css-background' }));
        }
      });
    });
  }

  return results;
}

export function isAbsoluteUrl(url: string): boolean {
  return /^https?:\/\//i.test(url);
}

/** Resolves a raw attribute value to an absolute-ish URL, preserving any query string. */
export function resolveUrl(raw: string, baseUrl?: string): string | null {
  const trimmed = raw.trim().replace(/^['"]|['"]$/g, '');
  if (!trimmed) return null;
  if (/^(data|javascript|vbscript|blob):/i.test(trimmed)) return null;

  if (isAbsoluteUrl(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;

  if (baseUrl && baseUrl.trim()) {
    const normalizedBase = isAbsoluteUrl(baseUrl.trim()) ? baseUrl.trim() : `https://${baseUrl.trim()}`;
    try {
      return new URL(trimmed, normalizedBase).toString();
    } catch {
      return trimmed;
    }
  }

  return trimmed;
}

export function dedupePreserveOrder<T extends { url: string }>(items: T[]): { unique: T[]; duplicateCount: number } {
  const seen = new Set<string>();
  const unique: T[] = [];
  let duplicateCount = 0;
  for (const item of items) {
    if (seen.has(item.url)) {
      duplicateCount++;
      continue;
    }
    seen.add(item.url);
    unique.push(item);
  }
  return { unique, duplicateCount };
}

export function filenameFromUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const last = parsed.pathname.split('/').filter(Boolean).pop();
    if (last) return decodeURIComponent(last);
  } catch {
    const clean = url.split('?')[0].split('#')[0];
    const last = clean.split('/').filter(Boolean).pop();
    if (last) return last;
  }
  return 'image';
}
