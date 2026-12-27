/*
 * Berry hors de l'app : alertes sur le téléphone, et ouverture sans réseau.
 *
 * Les données (collection, classeurs…) ont leurs propres copies, voir
 * lib/copies.ts. Ici on ne garde que de quoi afficher l'app : ses pages, son
 * code et les images des cartes déjà vues.
 */
const PAGES = "berry-pages-1";
const CODE = "berry-code-1";
const IMAGES = "berry-images-1";
const MINE = /^berry-(pages|code|images)-/;
/** Nombre de réponses gardées, les plus anciennes partant d'abord. */
const LIMITS = { [PAGES]: 60, [CODE]: 300, [IMAGES]: 3000 };
/** Réseau trop lent : au-delà, on montre la page gardée. */
const PATIENCE_MS = 4000;

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (MINE.test(name) && !(name in LIMITS)) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

let writes = 0;
async function keep(name, key, response) {
  try {
    const cache = await caches.open(name);
    await cache.put(key, response);
    // Compter à chaque image coûterait plus cher que l'image.
    if (++writes % 40 !== 0) return;
    const known = await cache.keys();
    await Promise.all(known.slice(0, Math.max(0, known.length - LIMITS[name])).map((old) => cache.delete(old)));
  } catch {
    /* stockage plein ou bloqué : l'app marche sans */
  }
}

async function cacheFirst(event, name) {
  const known = await caches.match(event.request, { cacheName: name });
  if (known) return known;
  const fresh = await fetch(event.request);
  if (fresh.ok) event.waitUntil(keep(name, event.request, fresh.clone()));
  return fresh;
}

async function page(event) {
  // Le contenu ne dépend pas de la requête : une seule copie par écran.
  const key = new URL(event.request.url).pathname;
  const network = fetch(event.request).then((fresh) => {
    if (fresh.ok) event.waitUntil(keep(PAGES, key, fresh.clone()));
    return fresh;
  });
  const known = await caches.match(key, { cacheName: PAGES });
  if (!known) {
    return network.catch(async (error) => {
      const home = await caches.match("/collection", { cacheName: PAGES });
      if (home) return home;
      throw error;
    });
  }
  const late = new Promise((resolve) => setTimeout(resolve, PATIENCE_MS, known));
  return Promise.race([network.catch(() => known), late]);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(page(event));
  // Le nom de ces fichiers change avec leur contenu.
  else if (url.pathname.startsWith("/_next/static/")) event.respondWith(cacheFirst(event, CODE));
  else if (url.pathname.startsWith("/cartes/")) event.respondWith(cacheFirst(event, IMAGES));
});

self.addEventListener("push", (event) => {
  let alert = {};
  try {
    alert = event.data.json();
  } catch {
    /* message vide : le navigateur exige quand même une notification */
  }
  event.waitUntil(self.registration.showNotification(alert.title || "Berry", {
    body: alert.body || "",
    icon: "/icon-192.png",
    badge: "/badge.png",
    data: { url: alert.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  event.waitUntil((async () => {
    if (url.origin === self.location.origin) {
      const [client] = await self.clients.matchAll({ type: "window" });
      if (client) {
        await client.focus();
        if (await client.navigate(url.href).catch(() => null)) return;
      }
    }
    await self.clients.openWindow(url.href);
  })());
});
