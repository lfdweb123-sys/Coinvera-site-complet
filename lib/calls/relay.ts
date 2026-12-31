// Passerelle audio : reçoit le son d'un côté (navigateur ou téléphone), le fait traduire dans la langue de l'autre,
// et dépose la traduction dans la boîte de l'autre côté (la base fait le lien entre les deux connexions, même sur des serveurs différents).
import crypto from 'node:crypto';
import WebSocket from 'ws';
import { db } from '../firebase-admin';
import { dec } from '../apikey';
import { translateConfig } from './config';
import { pcmToPhone, phoneToPcm } from './audio';
import { checkLeg, Leg } from './token';
import { other, sessionRef, settle, touch } from './sessions';

type Sock = { readyState: number; send(d: string): void; close(): void; on(e: string, f: (...a: any[]) => void): void };
export type OpenUpstream = (key: string) => Sock;
const openai: OpenUpstream = key => new WebSocket('wss://api.openai.com/v1/realtime/translations?model=gpt-realtime-translate', { headers: { Authorization: `Bearer ${key}` } }) as unknown as Sock;
const BYTES_PER_SEC = 48_000, MAX_LIFE_MS = 285_000, BEAT_MS = 3000;

export function relay(ws: Sock, open: OpenUpstream = openai) {
  const conn = crypto.randomBytes(8).toString('hex');
  let id = '', leg: Leg = 'a', phone = false, streamSid = '', authed = false, closed = false, session: any = null;
  let up: Sock | null = null, openedAt = 0, sentSinceOpen = 0, pending = 0, key = '', count = 0, saved = '';
  let outAudio: Buffer[] = [], outText = '', lastText = 0;
  const stops: (() => void)[] = [];
  const toClient = (o: object) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
  const closeUp = () => { if (up) { const u = up; up = null; try { if (u.readyState === 1) u.send(JSON.stringify({ type: 'session.close' })); u.close(); } catch { /* déjà fermé */ } } };
  const end = async () => {
    if (closed) return; closed = true;
    stops.forEach(f => f()); closeUp(); await flush().catch(() => {}); await history().catch(() => {});
    if (id && pending) { const s = pending; pending = 0; await touch(id, leg, conn, s).catch(() => {}); }
    try { ws.close(); } catch { /* déjà fermé */ }
  };
  const put = (kind: 'audio' | 'text', data: string) => db.collection('translate_box').doc().set({ box: `${id}_${other(leg)}`, n: Date.now() * 100 + (count++ % 100), kind, data, atMs: Date.now() });
  async function flush() {
    if (!outAudio.length) return;
    const data = Buffer.concat(outAudio).toString('base64'); outAudio = [];
    await put('audio', data);
  }
  async function history() {
    if (!saved.trim()) return; const text = saved.slice(0, 4000); saved = '';
    await db.collection('translate_history').doc().set({ sessionId: id, leg, text, atMs: Date.now() });
  }
  const keep = () => !!(session?.mode === 'app' && session.historyA && session.historyB);   // texte gardé seulement si les deux participants l'acceptent
  function startUp() {
    if (up || closed || !key) return;
    const target = leg === 'a' ? session.langB : session.langA;
    const u = open(key); up = u; openedAt = Date.now(); sentSinceOpen = 0;
    u.on('open', () => u.send(JSON.stringify({ type: 'session.update', session: { audio: { input: { noise_reduction: { type: 'near_field' } }, output: { language: target } } } })));
    u.on('message', (raw: any) => {
      let e: any; try { e = JSON.parse(String(raw)); } catch { return; }
      if (e.type === 'session.output_audio.delta' && e.delta) outAudio.push(Buffer.from(e.delta, 'base64'));
      else if (e.type === 'session.output_transcript.delta' && e.delta) { outText += e.delta; lastText = Date.now(); if (keep()) saved += e.delta; toClient({ type: 'mine', delta: e.delta }); }
      else if (e.type === 'error') toClient({ type: 'warning' });
    });
    u.on('error', () => toClient({ type: 'warning' }));
    u.on('close', () => { if (up === u) up = null; });
  }
  function apply(s: any) {
    if (closed || !s) return;
    session = { ...session, ...s };
    if (s['conn' + leg.toUpperCase()] && s['conn' + leg.toUpperCase()] !== conn) return void end();
    if (s.status === 'ending' || s.status === 'ended') { toClient({ type: 'ended' }); return void end(); }
    const peer = Date.now() - (s['alive' + other(leg).toUpperCase()] ?? 0) < 15_000;
    toClient({ type: 'peer', connected: peer });
    if (peer) startUp(); else closeUp();
  }
  async function auth(token: string) {
    const t = checkLeg(token); if (!t) return void end();
    ({ id, leg } = t);
    const c = await translateConfig(); key = c.openaiKeyEnc ? dec(c.openaiKeyEnc) : '';
    const s = await touch(id, leg, conn, 0, true);
    if (!s || !['waiting', 'active'].includes(s.status) || !key) { toClient({ type: 'ended' }); return void end(); }
    authed = true; toClient({ type: 'ready' });
    stops.push(sessionRef(id).onSnapshot(d => apply(d.data())));
    stops.push(db.collection('translate_box').where('box', '==', `${id}_${leg}`).onSnapshot(q => {
      const docs = q.docChanges().filter(x => x.type === 'added').map(x => x.doc).sort((a, b) => a.data().n - b.data().n);
      for (const d of docs) {
        const m = d.data();
        if (Date.now() - m.atMs < 8000) {   // un son trop ancien est abandonné : on ne laisse pas le retard s'accumuler
          if (m.kind === 'text') toClient({ type: 'text', delta: m.data });
          else if (phone) toClient({ event: 'media', streamSid, media: { payload: pcmToPhone(Buffer.from(m.data, 'base64')).toString('base64') } });
          else toClient({ type: 'audio', data: m.data });
        }
        d.ref.delete().catch(() => {});
      }
    }));
    const out = setInterval(() => { flush().catch(() => {}); if (outText && Date.now() - lastText > 200) { const t2 = outText; outText = ''; put('text', t2).catch(() => {}); } }, 250);
    const beat = setInterval(async () => {
      const add = pending; pending = 0;
      try {
        const s2 = await touch(id, leg, conn, add);
        if (!s2) return void end();
        apply(s2);
        if (Math.max(s2.secA ?? 0, s2.secB ?? 0) >= s2.maxMinutes * 60) { await sessionRef(id).set({ status: 'ending', endedAtMs: Date.now() }, { merge: true }); if (s2.mode !== 'phone') await settle(id); }
      } catch { pending += add; }
      history().catch(() => {});
    }, BEAT_MS);
    const life = setTimeout(end, MAX_LIFE_MS);   // la connexion est renouvelée avant la limite de durée du serveur
    stops.push(() => clearInterval(out), () => clearInterval(beat), () => clearTimeout(life));
  }
  function audio(pcm: Buffer) {
    if (!authed || !up || up.readyState !== 1 || !session || pcm.length % 2) return;
    const sec = pcm.length / BYTES_PER_SEC, used = (session['sec' + leg.toUpperCase()] ?? 0) + pending;
    // Jamais plus vite que le temps réel ni au-delà de la durée réservée : le coût reste couvert.
    if (sentSinceOpen + sec > (Date.now() - openedAt) / 1000 + 3 || used + sec > session.maxMinutes * 60) return;
    sentSinceOpen += sec; pending += sec;
    up.send(JSON.stringify({ type: 'session.input_audio_buffer.append', audio: pcm.toString('base64') }));
  }
  const guard = setTimeout(() => { if (!authed) end(); }, 10_000); stops.push(() => clearTimeout(guard));
  ws.on('message', (raw: any) => {
    if (closed) return;
    let m: any; try { m = JSON.parse(String(raw)); } catch { return; }
    if (m.type === 'hello' && !id) auth(String(m.token)).catch(end);
    else if (m.type === 'audio' && !phone && typeof m.data === 'string' && m.data.length < 200_000) audio(Buffer.from(m.data, 'base64'));
    else if (m.event === 'start' && !id) { phone = true; streamSid = String(m.start?.streamSid ?? ''); auth(String(m.start?.customParameters?.t ?? '')).catch(end); }
    else if (m.event === 'media' && phone && m.media?.payload) audio(phoneToPcm(Buffer.from(m.media.payload, 'base64')));
    else if (m.event === 'stop') end();
  });
  ws.on('close', () => end());
  ws.on('error', () => end());
}
