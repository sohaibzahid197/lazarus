import 'server-only';

/** Trimmed value, or null when missing or empty. */
function clean(value: string | null | undefined): string | null {
  const v = value?.trim();
  return v === undefined || v === '' ? null : v;
}

/**
 * The Client_Ip used by the Ip_Rate_Limiter (10.12, judge fix). In order:
 * the first `x-vercel-forwarded-for` entry, `x-real-ip`, then the LAST
 * `x-forwarded-for` entry (the one the nearest proxy added; earlier entries
 * can be sent by the client to dodge the limit), else `unknown`.
 */
export function clientIpFrom(headers: Headers): string {
  const vercel = clean(headers.get('x-vercel-forwarded-for')?.split(',')[0]);
  if (vercel !== null) return vercel;
  const real = clean(headers.get('x-real-ip'));
  if (real !== null) return real;
  const entries = (headers.get('x-forwarded-for') ?? '').split(',');
  return clean(entries[entries.length - 1]) ?? 'unknown';
}
