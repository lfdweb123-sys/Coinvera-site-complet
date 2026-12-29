import { z } from 'zod';
import { HttpError, requireUser } from '@/lib/auth';
import { rateLimit } from '@/lib/ratelimit';
import { webmail } from '@/lib/hosting/mail';
import { hostingFail } from '@/lib/hosting/route';
const ref = z.string().min(1).max(100).regex(/^[\w.-]+$/), folderS = z.string().min(1).max(200), uid = z.coerce.number().int().positive();
const enc = encodeURIComponent;
export async function GET(req: Request) {
  try { const u = await requireUser(req); await rateLimit('wm_' + u.uid, 120, 60); const q = new URL(req.url).searchParams;
    const m = await webmail(u.uid, ref.parse(q.get('plan')), ref.parse(q.get('box')));
    const view = q.get('view');
    if (view === 'calendars') return Response.json({ calendars: (await m.call('GET', '/calendars?perPage=50')).data });
    if (view === 'events') { const cal = enc(ref.parse(q.get('calendar'))), start = new Date(Date.now() - 7 * 86_400_000).toISOString(), end = new Date(Date.now() + 90 * 86_400_000).toISOString();
      return Response.json({ events: (await m.call('GET', `/calendars/${cal}/events?start=${enc(start)}&end=${enc(end)}`)).data }); }
    if (!q.get('folder')) return Response.json({ address: m.address, folders: (await m.call('GET', '/folders?perPage=50')).data, quota: await m.call('GET', '/quota').then((r: any) => r.data).catch(() => null) });
    const folder = enc(folderS.parse(q.get('folder')));
    if (!q.get('uid')) {
      const page = Math.max(1, Number(q.get('page')) || 1), text = (q.get('q') ?? '').slice(0, 100), query = `?page=${page}&perPage=25`;
      const r = text ? await m.call('POST', `/folders/${folder}/messages/search${query}`, { text }) : await m.call('GET', `/folders/${folder}/messages${query}`);
      return Response.json({ messages: r.data, pages: r.pagination?.totalPages ?? 1 });
    }
    const msg = `/folders/${folder}/messages/${uid.parse(q.get('uid'))}`, att = q.get('attachment');
    if (att) { const r: Response = await m.call('GET', `${msg}/attachments/${enc(att.slice(0, 100))}`, undefined, true);
      // Toujours en téléchargement : une pièce jointe n'est jamais affichée sur notre domaine.
      return new Response(r.body, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment', 'X-Content-Type-Options': 'nosniff' } }); }
    if (q.get('source')) { const r: Response = await m.call('GET', `${msg}/source`, undefined, true);
      return new Response(r.body, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="message.eml"', 'X-Content-Type-Options': 'nosniff' } }); }
    const [head, body] = await Promise.all([m.call('GET', msg), m.call('GET', msg + '/text')]);
    return Response.json({ message: head.data, text: body.data?.text ?? '', html: body.data?.html ?? '' });
  } catch (e) { return hostingFail(e); }
}
const addr = z.array(z.string().email().max(160)).max(50);
const Body = z.object({ plan: ref, box: ref, action: z.enum(['send', 'draft', 'seen', 'unseen', 'move', 'delete', 'flag', 'unflag', 'bulkDelete', 'bulkMove', 'bulkSeen', 'bulkUnseen', 'newFolder', 'renameFolder', 'dropFolder', 'newEvent', 'dropEvent']), folder: folderS.optional(),
  uids: z.array(z.number().int().positive()).max(100).optional(), name: z.string().trim().min(1).max(100).optional(), calendar: ref.optional(), event: ref.optional(), start: z.string().max(40).optional(), end: z.string().max(40).optional(), title: z.string().max(200).optional(), description: z.string().max(2000).optional(), location: z.string().max(200).optional(), uid: z.number().int().positive().optional(), target: folderS.optional(),
  to: addr.default([]), cc: addr.default([]), bcc: addr.default([]), subject: z.string().max(400).default(''), text: z.string().max(200_000).default(''), mode: z.enum(['reply', 'forward']).optional(),
  attachments: z.array(z.object({ filename: z.string().min(1).max(200), content: z.string().max(4_000_000), contentType: z.string().max(100).optional() })).max(5).default([]) });
export async function POST(req: Request) {
  try { const u = await requireUser(req); await rateLimit('wmw_' + u.uid, 60, 60); const b = Body.parse(await req.json()); const m = await webmail(u.uid, b.plan, b.box);
    const ref2 = b.uid && b.folder ? { uid: b.uid, folder: b.folder } : null;
    const dir = () => { if (!b.folder) throw new HttpError(400, 'invalid_request'); return `/folders/${enc(b.folder)}`; };
    const uids = () => { if (!b.uids?.length) throw new HttpError(400, 'invalid_request'); return b.uids; };
    if (b.action === 'bulkDelete') await m.call('POST', dir() + '/messages/delete', { uids: uids() });
    else if (b.action === 'bulkMove') { if (!b.target) throw new HttpError(400, 'invalid_request'); await m.call('POST', dir() + '/messages/move', { uids: uids(), targetFolder: b.target }); }
    else if (b.action === 'bulkSeen' || b.action === 'bulkUnseen') await m.call('POST', dir() + '/messages/flags', { uids: uids(), ...(b.action === 'bulkSeen' ? { addFlags: ['\\Seen'] } : { removeFlags: ['\\Seen'] }) });
    else if (b.action === 'newFolder') { if (!b.name) throw new HttpError(400, 'invalid_request'); await m.call('POST', '/folders', { name: b.name }); }
    else if (b.action === 'renameFolder') { if (!b.name) throw new HttpError(400, 'invalid_request'); await m.call('PUT', dir(), { name: b.name }); }
    else if (b.action === 'dropFolder') await m.call('DELETE', dir());
    else if (b.action === 'newEvent') { if (!b.calendar || !b.title || !b.start || !b.end) throw new HttpError(400, 'invalid_request');
      await m.call('POST', `/calendars/${enc(b.calendar)}/events`, { title: b.title, start: b.start, end: b.end, timeZone: 'UTC', ...(b.description ? { description: b.description } : {}), ...(b.location ? { location: b.location } : {}) }); }
    else if (b.action === 'dropEvent') { if (!b.calendar || !b.event) throw new HttpError(400, 'invalid_request'); await m.call('DELETE', `/calendars/${enc(b.calendar)}/events/${enc(b.event)}`); }
    else if (b.action === 'send' || b.action === 'draft') {
      if (b.action === 'send') { await rateLimit('wmsend_' + u.uid, 60, 3600); if (!b.to.length) throw new HttpError(400, 'invalid_request'); }
      const mail = { to: b.to, cc: b.cc, bcc: b.bcc, subject: b.subject, text: b.text, ...(b.attachments.length ? { attachments: b.attachments.map(a => ({ ...a, encoding: 'base64' })) } : {}) };
      if (b.action === 'draft') await m.call(b.uid ? 'PUT' : 'POST', b.uid ? `/drafts/${b.uid}` : '/drafts', mail);
      else await m.call('POST', '/send', { ...mail, ...(ref2 && b.mode === 'reply' ? { inReplyTo: ref2 } : {}), ...(ref2 && b.mode === 'forward' ? { forwardOf: ref2 } : {}) });
    } else {
      if (!ref2) throw new HttpError(400, 'invalid_request');
      const path = `/folders/${enc(ref2.folder)}/messages/${ref2.uid}`;
      if (b.action === 'seen' || b.action === 'unseen') await m.call('PATCH', path, b.action === 'seen' ? { addFlags: ['\\Seen'] } : { removeFlags: ['\\Seen'] });
      else if (b.action === 'flag' || b.action === 'unflag') await m.call('PATCH', path, b.action === 'flag' ? { addFlags: ['\\Flagged'] } : { removeFlags: ['\\Flagged'] });
      else if (b.action === 'move') { if (!b.target) throw new HttpError(400, 'invalid_request'); await m.call('POST', path + '/move', { targetFolder: b.target }); }
      else await m.call('DELETE', path);
    }
    return Response.json({ ok: true });
  } catch (e) { return hostingFail(e); }
}
