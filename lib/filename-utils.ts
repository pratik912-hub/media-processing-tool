// Isomorphic (browser + Node) filename helpers shared by the HTML Image
// Extractor's client component and its server-side ZIP/proxy routes.

export function sanitizeFilename(name: string): string {
  const noPath = (name || '').split(/[\\/]/).pop() || 'image';
  const cleaned = noPath
    .replace(/[\x00-\x1f<>:"|?*]/g, '_')
    .replace(/^\.+/, '')
    .trim();
  const truncated = cleaned.slice(0, 180);
  return truncated || 'image';
}

/**
 * Sanitizes `name`, then appends `-1`, `-2`, ... (before the extension) until
 * it no longer collides with anything already in `used`. Mutates `used`.
 */
export function uniqueFilename(name: string, used: Set<string>): string {
  const base = sanitizeFilename(name);
  if (!used.has(base)) {
    used.add(base);
    return base;
  }

  const dotIndex = base.lastIndexOf('.');
  const stem = dotIndex > 0 ? base.slice(0, dotIndex) : base;
  const ext = dotIndex > 0 ? base.slice(dotIndex) : '';

  let counter = 1;
  let candidate = `${stem}-${counter}${ext}`;
  while (used.has(candidate)) {
    counter++;
    candidate = `${stem}-${counter}${ext}`;
  }
  used.add(candidate);
  return candidate;
}
