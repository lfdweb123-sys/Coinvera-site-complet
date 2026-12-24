// Signale les pages du sitemap à IndexNow (Bing et moteurs partenaires). À lancer APRÈS un déploiement : node scripts/indexnow.mjs
// La clé n'est pas un secret : elle est publiée dans public/5f982248597ce10cd72fc0512f317a35.txt, c'est ainsi qu'IndexNow vérifie que le site est le vôtre.
const SITE = 'https://www.coinvera.me', KEY = '5f982248597ce10cd72fc0512f317a35';
const xml = await (await fetch(SITE + '/sitemap.xml')).text();
const urlList = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]).filter(u => u.startsWith(SITE));
if (!urlList.length) throw new Error('sitemap vide ou illisible');
const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: JSON.stringify({ host: new URL(SITE).host, key: KEY, keyLocation: `${SITE}/${KEY}.txt`, urlList }) });
console.log(r.status, r.statusText, `${urlList.length} adresses envoyées`);
