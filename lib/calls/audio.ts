// Conversion entre le son du téléphone (G.711 μ-law 8 kHz) et celui de la traduction (PCM 16 bits 24 kHz).
const BIAS = 0x84, CLIP = 32635;
export function mulawDecode(u: number) { u = ~u & 0xff; const t = (((u & 0x0f) << 3) + BIAS) << ((u & 0x70) >> 4); return u & 0x80 ? BIAS - t : t - BIAS; }
export function mulawEncode(s: number) {
  const sign = s < 0 ? 0x80 : 0; s = Math.min(Math.abs(s), CLIP) + BIAS;
  let e = 7; for (let m = 0x4000; !(s & m) && e > 0; m >>= 1) e--;
  return ~(sign | (e << 4) | ((s >> (e + 3)) & 0x0f)) & 0xff;
}
export function phoneToPcm(mulaw: Buffer) {
  const out = Buffer.alloc(mulaw.length * 6); let prev = 0;
  for (let i = 0; i < mulaw.length; i++) { const s = mulawDecode(mulaw[i]); for (let k = 0; k < 3; k++) out.writeInt16LE(Math.round(prev + ((s - prev) * (k + 1)) / 3), (i * 3 + k) * 2); prev = s; }
  return out;
}
export function pcmToPhone(pcm: Buffer) {
  const n = Math.floor(pcm.length / 6), out = Buffer.alloc(n);
  for (let i = 0; i < n; i++) out[i] = mulawEncode(Math.round((pcm.readInt16LE(i * 6) + pcm.readInt16LE(i * 6 + 2) + pcm.readInt16LE(i * 6 + 4)) / 3));
  return out;
}
