// Scénario d'un appel traduit : annonce, accord (touche 1), puis branchement du son sur la passerelle.
import { signedParams } from '@/lib/calls/webhook';
import { sessionRef } from '@/lib/calls/sessions';
import { langOf } from '@/lib/calls/languages';
import { signLeg } from '@/lib/calls/token';
import { SITE } from '@/lib/site';
const xml = (body: string) => new Response(`<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`, { headers: { 'Content-Type': 'text/xml' } });
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export async function POST(req: Request) {
  const r = await signedParams(req); if (!r) return new Response('invalid signature', { status: 403 });
  const id = r.q.get('s') ?? '', leg = r.q.get('l') === 'b' ? 'b' : 'a';
  const s = /^[\w-]{1,200}$/.test(id) ? (await sessionRef(id).get()).data() : null;
  if (!s || s.mode !== 'phone' || !['waiting', 'active'].includes(s.status)) return xml('<Hangup/>');
  const lang = langOf(leg === 'a' ? s.langA : s.langB)!, key = leg === 'a' ? 'consentA' : 'consentB';
  const url = esc(`${SITE}/api/webhooks/translate/voice?s=${encodeURIComponent(id)}&l=${leg}`);
  const say = (t: string) => `<Say language="${lang.say}">${esc(t)}</Say>`;
  if (r.params.get('Digits') === '1') await sessionRef(id).set({ [key]: true }, { merge: true });
  else if (!s[key]) return xml(r.q.get('asked') ? '<Hangup/>' : `<Gather numDigits="1" timeout="10" method="POST" action="${url}&amp;asked=1">${say(lang.notice + ' ' + lang.accept)}</Gather><Hangup/>`);
  const ws = SITE.replace(/^http/, 'ws') + '/api/translate/ws';
  return xml(`<Connect><Stream url="${esc(ws)}"><Parameter name="t" value="${esc(signLeg(id, leg, 3900))}"/></Stream></Connect><Redirect method="POST">${url}</Redirect>`);
}
