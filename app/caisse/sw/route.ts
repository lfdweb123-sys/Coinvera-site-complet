// Service worker de « La caisse » : rend l'application installable et affiche les notifications push. Il ne met RIEN en cache : aucune donnée de compte ou de paiement n'est conservée.
const SW = `self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',()=>{});
self.addEventListener('push',e=>{let m={};try{m=e.data?e.data.json():{}}catch{}const d=m.data||m;
e.waitUntil(self.registration.showNotification(d.title||'La caisse',{body:d.body||'',icon:'/caisse-icon-192.png',badge:'/caisse-icon-192.png',tag:d.tag||undefined,data:{url:d.url||'/app'}}))});
self.addEventListener('notificationclick',e=>{e.notification.close();const b=new URL(self.registration.scope).pathname.replace(/\\/$/,'');const u=b+((e.notification.data&&e.notification.data.url)||'/app');
e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(l=>{for(const c of l){if('focus' in c){c.navigate(u).catch(()=>{});return c.focus()}}return self.clients.openWindow(u)}))});`;
export const GET = () => new Response(SW, { headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/' } });
