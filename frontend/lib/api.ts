export interface VisionDetail {
  score: number;
  centering: string;
  corners: string;
  surface: string;
  confidence: string;
  caveats: string;
  printed_name?: string;
  printed_set_number?: string;
  ocr_confidence?: string;
  disclaimer: string;
}

export interface PriceDetail {
  price_eur: number;
  price_low_eur: number | null;
  price_high_eur: number | null;
  variation_7d_eur: number | null;
  rarity: string | null;
  series_name: string | null;
  matched_card: string;
  matched_code: string | null;
  confidence: string;
  reason: string;
  source: string;
  // Combien de versions portent ce code, et l'écart de prix entre elles.
  // Sert à montrer honnêtement à quel point le prix retenu est solide.
  candidates_count?: number;
  price_spread_eur?: number;
  candidates_min_eur?: number | null;
  candidates_max_eur?: number | null;
  uncertain?: boolean;
  // Alerte explicite, par exemple une carte à 1 800 € proposée à 60 €.
  warning?: string | null;
}

export interface CatalogStatus {
  sets: number;
  cards: number;
  cards_priced: number;
  prices_at: string | null;
}

export interface Listing {
  id: number;
  source: string;
  title: string;
  url: string;
  price: number;
  shipping_price: number;
  currency: string;
  photo_urls: string[];
  seller_username: string | null;
  seller_reliability_score: number | null;
  reference_price: number | null;
  reference_price_source: string | null;
  margin_net: number | null;
  margin_ratio: number | null;
  quality_text_score: number | null;
  condition_tier: string | null;
  price_low_eur: number | null;
  price_high_eur: number | null;
  price_match_confidence: string | null;
  price_detail: PriceDetail | null;
  quality_vision_score: number | null;
  quality_vision_detail: VisionDetail | null;
  deal_score: number | null;
  rarity_tier: string | null;
  status: string;
  first_seen_at: string;
  last_seen_at: string;
  /** Corrections que tu as saisies toi-même sur cette annonce. */
  manual_status: string | null;
  manual_reference_price: number | null;
  manual_reviewed_at: string | null;
}

export interface AppSettings {
  deal_score_threshold: number;
  margin_weight: number;
  quality_weight: number;
  seller_weight: number;
  check_interval_minutes: number;
  /** Les annonces à ce prix ou en dessous sont masquées. */
  min_listing_price: number;
  /** Variation (%) à partir de laquelle une de tes cartes déclenche une alerte. */
  value_alert_percent: number;
}

export type SortField = "deal_score" | "margin_net" | "first_seen_at" | "price";
export type SortOrder = "asc" | "desc";

// En dev local sans variable d'env définie, on suppose le backend sur le
// port 8000 (voir README > lancement local). En production, définir
// NEXT_PUBLIC_API_URL vers l'URL du backend déployé (ex: Render).
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

const ACCESS_CODE_KEY = "berry.accessCode";

/** Émis quand le serveur réclame le code d'accès (voir AccessGate). */
export const ACCESS_REQUIRED_EVENT = "berry:access-required";

export const hasAccessCode = () => Boolean(localStorage.getItem(ACCESS_CODE_KEY));

export function saveAccessCode(code: string | null) {
  if (code === null) localStorage.removeItem(ACCESS_CODE_KEY);
  else localStorage.setItem(ACCESS_CODE_KEY, code);
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly detail: string) {
    super(message);
  }
}

/** Appel brut : ajoute le code d'accès et transforme les échecs en ApiError. */
export async function apiRequest(path: string, init?: RequestInit): Promise<Response> {
  const code = typeof window === "undefined" ? null : localStorage.getItem(ACCESS_CODE_KEY);
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(code ? { "X-Access-Code": encodeURIComponent(code) } : {}),
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event(ACCESS_REQUIRED_EVENT));
    // On remonte le detail renvoye par le backend quand il y en a un :
    // sans ca, toute erreur ressemblait a "la recherche a echoue", sans
    // moyen de savoir pourquoi depuis le navigateur.
    let detail = "";
    try {
      const body = await res.json();
      detail = typeof body?.detail === "string" ? body.detail : "";
    } catch {
      /* corps non JSON : on garde juste le code HTTP */
    }
    throw new ApiError(
      `Erreur API ${res.status} sur ${path}${detail ? ` — ${detail}` : ""}`,
      res.status,
      detail
    );
  }
  return res;
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await apiRequest(path, init);
  return res.status === 204 ? (undefined as T) : res.json();
}

export function fetchListings(params: {
  sortBy?: SortField;
  order?: SortOrder;
  minScore?: number;
}): Promise<Listing[]> {
  const qs = new URLSearchParams();
  if (params.sortBy) qs.set("sort_by", params.sortBy);
  if (params.order) qs.set("order", params.order);
  if (params.minScore !== undefined) qs.set("min_score", String(params.minScore));
  return apiFetch<Listing[]>(`/api/listings?${qs.toString()}`);
}

export function fetchSettings(): Promise<AppSettings> {
  return apiFetch<AppSettings>("/api/settings");
}

export function updateSettings(update: Partial<AppSettings>): Promise<AppSettings> {
  return apiFetch<AppSettings>("/api/settings", {
    method: "PUT",
    body: JSON.stringify(update),
  });
}

/** Dernier passage du radar sur Vinted, et pourquoi il a échoué le cas échéant. */
export interface RadarStatus {
  enabled: boolean;
  at: string | null;
  ok: boolean | null;
  /** Dernier passage réussi. */
  ok_at: string | null;
  seen: number;
  added: number;
  code: "forbidden" | "unreadable" | "network" | "refused" | "cooldown" | "http" | "changed" | "error" | null;
  message: string | null;
}

export const fetchRadarStatus = () => apiFetch<RadarStatus>("/api/listings/status");

export function triggerCheckNow(): Promise<{ status: string }> {
  return apiFetch<{ status: string }>("/api/admin/run-check-now", { method: "POST" });
}

export function fetchCatalogStatus(): Promise<CatalogStatus> {
  return apiFetch<CatalogStatus>("/api/admin/catalog-status");
}

/**
 * Correction manuelle d'une annonce.
 * - "wrong_card" : la carte identifiée n'est pas la bonne → le prix est
 *   effacé et plus rien n'est retenté automatiquement.
 * - "set_price"  : tu donnes toi-même le prix du marché.
 * - "hide"       : masquer cette annonce.
 * - "reset"      : oublier ta correction, revenir à l'automatique.
 */
export type CorrectionAction = "wrong_card" | "set_price" | "hide" | "reset";

export function correctListing(
  listingId: number,
  action: CorrectionAction,
  price?: number
): Promise<Listing> {
  return apiFetch<Listing>(`/api/listings/${listingId}/correction`, {
    method: "POST",
    body: JSON.stringify({ action, price: price ?? null }),
  });
}

export type SearchJobStatus = "pending" | "running" | "done" | "error";

export interface SearchJob {
  job_id: string;
  query: string;
  status: SearchJobStatus;
  message: string;
  error: string | null;
  result_count: number;
  elapsed_seconds: number;
  listings?: Listing[];
}

// Intervalle entre deux verifications de l'avancement, et duree max avant
// d'abandonner. Mesure sur la prod le 25/08/2026 : 325 s
// (92 annonces toutes nouvelles a scorer). Le plafond precedent de 6 min
// passait a 35 s pres — on prend une vraie marge, quitte a ce que
// l'utilisateur abandonne de lui-meme avant.
const SEARCH_POLL_INTERVAL_MS = 2000;
const SEARCH_MAX_WAIT_MS = 12 * 60 * 1000;

function startSearch(query: string): Promise<SearchJob> {
  return apiFetch<SearchJob>(
    `/api/listings/search?q=${encodeURIComponent(query)}`,
    { method: "POST" }
  );
}

function fetchSearchJob(jobId: string): Promise<SearchJob> {
  return apiFetch<SearchJob>(`/api/listings/search/${encodeURIComponent(jobId)}`);
}

/**
 * Lance une recherche ciblee et attend son resultat.
 *
 * La recherche ne tient PAS dans une seule requete HTTP (1 a 5 min de
 * travail cote serveur : Vinted en direct, puis scoring de chaque
 * annonce). Le backend rend donc un identifiant de job tout de suite, et
 * on vient chercher l'avancement toutes les 2 s. C'est ce qui corrige la
 * barre de recherche qui ne rendait jamais rien dans le navigateur.
 */
export async function searchListings(
  query: string,
  onProgress?: (message: string) => void,
  signal?: AbortSignal
): Promise<Listing[]> {
  const job = await startSearch(query);
  const deadline = Date.now() + SEARCH_MAX_WAIT_MS;

  let current = job;
  while (Date.now() < deadline) {
    // La page a ete quittee : on arrete de sonder, sans erreur bruyante.
    if (signal?.aborted) throw new DOMException("Recherche annulée", "AbortError");
    if (current.status === "done") return current.listings ?? [];
    if (current.status === "error") {
      throw new Error(current.error || "La recherche a echoue cote serveur.");
    }
    onProgress?.(current.message);
    await new Promise((r) => setTimeout(r, SEARCH_POLL_INTERVAL_MS));
    current = await fetchSearchJob(job.job_id);
  }

  throw new Error(
    "La recherche prend anormalement longtemps (plus de 12 minutes). " +
      "Réessaie dans un moment."
  );
}
