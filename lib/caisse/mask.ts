// Masquage « à moitié » des informations personnelles affichées : on garde le début et la fin, on cache le milieu.
export function half(v: string) {
  const s = String(v ?? ''), n = s.length; if (n < 2) return s; const hide = Math.ceil(n / 2), start = Math.ceil((n - hide) / 2);
  return s.slice(0, start) + '•'.repeat(hide) + s.slice(start + hide);
}
export const maskEmail = (e: string) => { const [a, d] = String(e ?? '').split('@'); return d ? `${half(a)}@${d}` : half(a); };
export const maskName = (n: string) => String(n ?? '').split(' ').map(half).join(' ');
export const maskPhone = (p: string) => half(String(p ?? '').replace(/\s/g, ''));
