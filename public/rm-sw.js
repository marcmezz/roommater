// =====================================================================
// Service worker di Roommater
// È quello di Angular (cache, notifiche push, click sulle notifiche)
// più una cosa sola: il numerino sull'icona dell'app quando arriva una push,
// anche ad app chiusa. Quando l'app è aperta, il numero esatto lo imposta lei.
// =====================================================================

importScripts('./ngsw-worker.js');

const BADGE_CACHE = 'rm-badge';
const BADGE_KEY = '/__badge';

async function readBadge() {
  const cache = await caches.open(BADGE_CACHE);
  const res = await cache.match(BADGE_KEY);
  return res ? Number(await res.text()) || 0 : 0;
}

async function writeBadge(count) {
  const cache = await caches.open(BADGE_CACHE);
  await cache.put(BADGE_KEY, new Response(String(count)));
  if ('setAppBadge' in self.navigator) {
    if (count > 0) await self.navigator.setAppBadge(count);
    else await self.navigator.clearAppBadge();
  }
}

self.addEventListener('push', (event) => {
  event.waitUntil(
    readBadge()
      .then((count) => writeBadge(count + 1))
      .catch(() => undefined),
  );
});
