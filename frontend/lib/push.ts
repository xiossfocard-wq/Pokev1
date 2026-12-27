import { addDevice, fetchAlerts, removeDevice, type Device } from "./account";

/** Abonnement de cet appareil : son numéro côté serveur et son adresse de réception. */
const KEY = "berry.push";
interface Saved { id: number; endpoint: string }

function saved(): Saved | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    return null;
  }
}

export type PushSupport = "ok" | "blocked" | "install" | "none";

/** « install » : iPhone, où seule l'app posée sur l'écran d'accueil reçoit des alertes. */
export function pushSupport(): PushSupport {
  if ("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)
    return Notification.permission === "denied" ? "blocked" : "ok";
  return /iPhone|iPad/.test(navigator.userAgent) ? "install" : "none";
}

/** Cet appareil fait-il partie de ceux que le serveur connaît ? */
export const isThisDevice = (device: Device) => device.id === saved()?.id;

const bytes = (base64url: string) =>
  Uint8Array.from(atob(base64url.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function deviceName(): string {
  const agent = navigator.userAgent;
  const machine = /Android/.test(agent) ? "Téléphone Android" : /iPhone/.test(agent) ? "iPhone" : /iPad/.test(agent) ? "iPad"
    : /Windows/.test(agent) ? "PC Windows" : /Mac/.test(agent) ? "Mac" : "Ordinateur";
  const browser = /Edg/.test(agent) ? "Edge" : /SamsungBrowser/.test(agent) ? "Samsung Internet" : /Firefox/.test(agent) ? "Firefox"
    : /Chrome/.test(agent) ? "Chrome" : /Safari/.test(agent) ? "Safari" : null;
  return browser ? `${machine}, ${browser}` : machine;
}

async function subscribe(publicKey: string): Promise<void> {
  const { pushManager } = await navigator.serviceWorker.ready;
  // Une adresse liée à d'anciennes clés du serveur empêcherait d'en créer une neuve.
  await (await pushManager.getSubscription())?.unsubscribe();
  const subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(publicKey) });
  const { endpoint } = subscription;
  const { p256dh, auth } = subscription.toJSON().keys!;
  const { id } = await addDevice({ endpoint, p256dh, auth, label: deviceName() });
  localStorage.setItem(KEY, JSON.stringify({ id, endpoint } satisfies Saved));
}

/** Demande l'autorisation puis inscrit l'appareil. Faux si elle est refusée. */
export async function enablePush(publicKey: string): Promise<boolean> {
  if ((await Notification.requestPermission()) !== "granted") return false;
  await subscribe(publicKey);
  return true;
}

export async function disablePush(): Promise<void> {
  const device = saved();
  const { pushManager } = await navigator.serviceWorker.ready;
  await (await pushManager.getSubscription())?.unsubscribe();
  localStorage.removeItem(KEY);
  if (device) await removeDevice(device.id);
}

/** Le navigateur change parfois d'adresse sans prévenir : on la redonne au serveur. */
export async function renewPush(): Promise<void> {
  const device = saved();
  if (!device || pushSupport() !== "ok" || Notification.permission !== "granted") return;
  const { pushManager } = await navigator.serviceWorker.ready;
  const now = await pushManager.getSubscription();
  if (now?.endpoint !== device.endpoint) await subscribe((await fetchAlerts()).public_key);
}
