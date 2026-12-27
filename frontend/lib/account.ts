import { apiFetch, saveAccessCode } from "./api";
import { send } from "./collection";

// --- Code d'accès ---
/** « server » : fixé par ACCESS_CODE ; « app » : choisi dans les réglages ; null : ouvert à tous. */
export type AccessManager = "server" | "app" | null;
export const MIN_CODE_LENGTH = 6;

export const fetchAccess = async () => (await apiFetch<{ managed_by: AccessManager }>("/api/access")).managed_by;

/** Choisit, change ou retire (null) le code. Cet appareil le retient aussitôt. */
export async function changeAccess(code: string | null): Promise<AccessManager> {
  const { managed_by } = await send<{ managed_by: AccessManager }>("PUT", "/api/access", { code });
  saveAccessCode(code);
  return managed_by;
}

// --- Alertes ---
export interface Device {
  id: number;
  label: string;
  created_at: string;
  last_sent_at: string | null;
}
export interface Alerts {
  public_key: string;
  /** Autres canaux réglés sur le serveur. */
  channels: ("telegram" | "email")[];
  devices: Device[];
}
export const fetchAlerts = () => apiFetch<Alerts>("/api/alerts");
export const addDevice = (device: { endpoint: string; p256dh: string; auth: string; label: string }) =>
  send<Device>("POST", "/api/alerts/devices", device);
export const removeDevice = (id: number) => send<void>("DELETE", `/api/alerts/devices/${id}`);
export const testAlerts = () => send<{ sent: ("push" | "telegram" | "email")[] }>("POST", "/api/alerts/test");

// --- Ancienne app One Piece ---
const OLD_APP = "https://one-piece-deal-hunter-backend.onrender.com";
/** Son hébergement gratuit met jusqu'à une minute à se réveiller. */
const OLD_APP_WAIT_MS = 90_000;

export interface OldApp {
  cartes: { exemplaires?: { achetee_le?: string | null }[] }[];
  suivi: unknown[];
}
export interface OldAppImport {
  imported_at: string | null;
  /** Date d'ajout, là-bas, de la dernière carte reprise. */
  until: string | null;
}
async function readOldApp<T>(path: string): Promise<T> {
  const answer = await fetch(`${OLD_APP}${path}`, { cache: "no-store", signal: AbortSignal.timeout(OLD_APP_WAIT_MS) });
  if (!answer.ok) throw new Error(`HTTP ${answer.status}`);
  return answer.json();
}
/** Lit la collection et la liste de l'autre app. Rien n'y est modifié. */
export async function fetchOldApp(): Promise<OldApp> {
  const { cartes } = await readOldApp<{ cartes: OldApp["cartes"] }>("/api/collection");
  return { cartes, suivi: await readOldApp<unknown[]>("/api/suivi") };
}
export const fetchLastImport = () => apiFetch<OldAppImport>("/api/old-app");
export const importOldApp = (data: OldApp) =>
  send<{ added: number; wished: number; unknown: string[] }>("POST", "/api/old-app", data);
