'use client';
// Micro -> PCM 16 bits 24 kHz, et lecture de la voix traduite. Le micro n'est ouvert que pendant l'appel.
export const toBase64 = (b: ArrayBuffer) => { let s = ''; const u = new Uint8Array(b); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
export async function openAudio(onChunk: (b64: string) => void) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
  const ctx = new AudioContext({ sampleRate: 24000 });
  await ctx.resume();
  const source = ctx.createMediaStreamSource(stream), node = ctx.createScriptProcessor(4096, 1, 1), mute = ctx.createGain();
  mute.gain.value = 0; let muted = false, next = 0;
  node.onaudioprocess = e => {
    const f = e.inputBuffer.getChannelData(0), out = new Int16Array(f.length);
    if (!muted) for (let i = 0; i < f.length; i++) out[i] = Math.max(-1, Math.min(1, f[i])) * 0x7fff;
    onChunk(toBase64(out.buffer));
  };
  source.connect(node); node.connect(mute); mute.connect(ctx.destination);
  return {
    play(b64: string) {
      const raw = atob(b64), n = raw.length >> 1; if (!n) return;
      const buf = ctx.createBuffer(1, n, 24000), ch = buf.getChannelData(0);
      for (let i = 0; i < n; i++) { let v = raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8); if (v > 32767) v -= 65536; ch[i] = v / 32768; }
      if (next - ctx.currentTime > 4) next = ctx.currentTime;   // trop de retard : on rattrape
      next = Math.max(next, ctx.currentTime + 0.05);
      const s = ctx.createBufferSource(); s.buffer = buf; s.connect(ctx.destination); s.start(next); next += buf.duration;
    },
    mute(m: boolean) { muted = m; },
    close() { node.onaudioprocess = null; stream.getTracks().forEach(t => t.stop()); ctx.close().catch(() => {}); },
  };
}
