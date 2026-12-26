export type ListingSource = "ebay" | "vinted";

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
  price_eur: number | null;
  price_low_eur: number | null;
  price_high_eur: number | null;
  variation_7d_eur: number | null;
  rarity: string | null;
  series_name: string | null;
  matched_card: string;
  matched_code: string | null;
  // « shanks-parallele-1 » : le rang de la version, qui donne la fiche à
  // choisir sur Cardmarket (V.1, V.2, V.3).
  matched_name_slug?: string | null;
  confidence: string;
  reason: string;
  source: string;
  // Combien de cartes portaient ce nom, et l'écart de prix entre elles.
  // Sert à montrer honnêtement à quel point le prix retenu est solide.
  candidates_count?: number;
  price_spread_eur?: number;
  candidates_min_eur?: number | null;
  candidates_max_eur?: number | null;
  uncertain?: boolean;
  // Alerte explicite (ex : le titre annonce une carte « V » mais la carte
  // trouvée dans l'index est la carte de base).
  warning?: string | null;
  // Lot ou carte gradée : le prix d'une carte brute à l'unité ne s'applique
  // pas, l'annonce reste visible mais sans marge. La phrase dit pourquoi.
  non_comparable?: string;
  // « Trop beau pour être vrai » : prix demandé sous le quart de la cote.
  alerte?: string;
  // L'état retenu a décoté la cote (LP, MP…) avant le calcul de la marge.
  etat_retenu?: { etat: string; coefficient: number; reference_ajustee: number };
}

/** Le coût réel d'un achat, poste par poste (voir scoring/margin.py). */
export interface PurchaseCostDetail {
  article: number;
  protection: number;
  origine_protection: string | null;
  port: number;
  port_estime: boolean;
  total: number;
}

export interface PriceIndexStatus {
  cards_in_index: number;
  cards_priced: number;
  prices_updated_at: string | null;
  cards_unpriced: number;
  progress_percent: number;
  // Anciens noms, conservés le temps que les appelants migrent. Ils ne
  // décrivent plus une synchronisation de séries — elle n'existe plus —
  // mais le même décompte exprimé en cartes.
  series_known: number;
  series_synced: number;
  series_pending: number;
}

export interface Listing {
  id: number;
  source: ListingSource;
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
  is_vintage: boolean;
  is_popular_character: boolean;
  status: string;
  first_seen_at: string;
  last_seen_at: string;
  /** Corrections que tu as saisies toi-même sur cette annonce. */
  manual_status: string | null;
  manual_reference_price: number | null;
  manual_reviewed_at: string | null;
  /** Ce que coûte vraiment l'achat : protection acheteur et port compris. */
  purchase_cost_eur?: number | null;
  purchase_cost_detail?: PurchaseCostDetail | null;
  /** L'état coché par le vendeur sur Vinted (« Très bon état »…). */
  seller_condition?: string | null;
  /** Mode collection : ce que l'achat coûte de moins que la cote (ajustée à
   *  l'état), frais compris. Négatif quand l'annonce est plus chère. */
  savings_eur?: number | null;
  savings_ratio?: number | null;
  /** La fiche reconnue : repère les cartes de « Ma liste » sur le radar. */
  matched_card_id?: number | null;
  /** Les avis du vendeur ont-ils été relevés ? (pas sur la recherche Vinted) */
  vendeur_connu?: boolean;
  /** Le texte de l'annonce dit-il quelque chose de l'état ? */
  texte_informatif?: boolean;
  /** Le prix à la première collecte, quand le vendeur l'a changé depuis. */
  price_initial?: number | null;
  price_changed_at?: string | null;
}

/**
 * Ce que « bonne affaire » veut dire. Collection : payer la carte moins cher
 * que sa cote, frais d'achat compris. Revente : la marge après les frais de
 * revente sur Cardmarket.
 */
export type ModeEvaluation = "collection" | "revente";

export interface AppSettings {
  mode_evaluation: ModeEvaluation;
  deal_score_threshold: number;
  margin_weight: number;
  quality_weight: number;
  seller_weight: number;
  check_interval_minutes: number;
  /** Les annonces à ce prix ou en dessous sont masquées. */
  min_listing_price: number;
}

export type SortField = "deal_score" | "margin_net" | "savings_eur" | "first_seen_at" | "price";
export type SortOrder = "asc" | "desc";

// En dev local sans variable d'env définie, on suppose le backend sur le
// port 8000 (voir README > lancement local). En production, définir
// NEXT_PUBLIC_API_URL vers l'URL du backend déployé (ex: Render).
const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers || {}) },
    cache: "no-store",
  });
  if (!res.ok) {
    // On remonte le detail renvoye par le backend quand il y en a un :
    // sans ca, toute erreur ressemblait a "la recherche a echoue", sans
    // moyen de savoir pourquoi depuis le navigateur.
    let detail = "";
    try {
      const body = await res.json();
      detail = typeof body?.detail === "string" ? ` — ${body.detail}` : "";
    } catch {
      /* corps non JSON : on garde juste le code HTTP */
    }
    throw new Error(`Erreur API ${res.status} sur ${path}${detail}`);
  }
  return res.json();
}

export function fetchListings(params: {
  source?: ListingSource;
  sortBy?: SortField;
  order?: SortOrder;
  minScore?: number;
}): Promise<Listing[]> {
  const qs = new URLSearchParams();
  if (params.source) qs.set("source", params.source);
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

export function triggerCheckNow(): Promise<{ status: string }> {
  return apiFetch<{ status: string }>("/api/admin/run-check-now", { method: "POST" });
}

export function fetchPriceIndexStatus(): Promise<PriceIndexStatus> {
  return apiFetch<PriceIndexStatus>("/api/admin/price-index-status");
}

export function triggerPriceSync(batchSize = 12): Promise<{ status: string }> {
  return apiFetch<{ status: string }>(
    `/api/admin/sync-prices?batch_size=${batchSize}`,
    { method: "POST" }
  );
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
// d'abandonner. Mesure sur la prod le 25/08/2026 : 325 s pour une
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
 * travail cote serveur : Vinted + eBay en direct, puis scoring de chaque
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

// ---------------------------------------------------------------------------
// Catalogue de cartes (nouvelle direction du 10/10/2026)
//
// Ces appels partent du CATALOGUE (quelles cartes existent, a quel prix,
// dans quel theme, lesquelles montent), la ou fetchListings part des
// ANNONCES Vinted/eBay. Les deux cohabitent : on repere ici une carte qui
// monte, on la traque ensuite dans les annonces.
// ---------------------------------------------------------------------------

export type TrendDirection = "hausse" | "baisse" | "stable" | "inconnu";
export type TrendIntensity = "forte" | "moderee" | "faible" | "inconnu";

export interface Trend7d {
  variation_eur: number | null;
  variation_pct: number | null;
  direction: TrendDirection;
  intensite: TrendIntensity;
  label: string;
}

export interface CatalogCard {
  id: number;
  card_code: string | null;
  name_slug: string;
  display_name: string;
  series_name: string | null;
  rarity: string | null;
  price_eur: number | null;
  price_low_eur: number | null;
  price_high_eur: number | null;
  // Rappel porte depuis le backend : la fourchette vient de la volatilite
  // recente, ce ne sont PAS des extremes de ventes conclues.
  price_range_is_derived: boolean;
  themes: string[];
  image_url: string | null;
  image_source: string | null;
  // Langue du NOM affiché, et d'où il vient. « en » signale une carte que
  // la liste officielle française ne contient pas — le jeu français
  // commence à OP09 — et non une carte absente du marché français.
  language: "fr" | "en" | null;
  language_note: string | null;
  trend_7d: Trend7d;
  // Annonces en vente pour cette carte, en ce moment. Portés jusqu'à la
  // grille pour répondre d'un coup d'œil à « laquelle de ces cartes a
  // quelque chose à prendre ? », au lieu d'ouvrir chaque fiche l'une après
  // l'autre. Comptés avec EXACTEMENT les mêmes exclusions que la fiche.
  listings_count: number;
  best_deal_score: number | null;
  updated_at: string | null;
}

export interface CardTheme {
  slug: string;
  label: string;
  description: string;
  famille: "sujet" | "type";
  card_count: number;
  price_min_eur: number | null;
  price_max_eur: number | null;
  price_avg_eur: number | null;
}

export interface CardFilterValues {
  rarities: string[];
  series: string[];
  price_min_eur: number | null;
  price_max_eur: number | null;
  themes: { slug: string; label: string; famille: "sujet" | "type" }[];
  total_cards: number;
  // Combien de fiches dans chaque langue. Sans ce compte, « 3 868 cartes »
  // laisserait croire à un catalogue français complet alors qu'une partie
  // porte encore son nom anglais.
  languages: { code: string | null; label: string; count: number }[];
}

export interface CardSearchResult {
  total: number;
  limite: number;
  decalage: number;
  cartes: CatalogCard[];
}

export type CardSortField = "prix" | "nom" | "variation" | "maj";

export interface CardSearchParams {
  q?: string;
  theme?: string;
  rarity?: string;
  series?: string;
  priceMin?: number;
  priceMax?: number;
  trend?: "hausse" | "baisse" | "toutes";
  withImage?: boolean;
  withListings?: boolean;
  language?: "fr" | "en" | "inconnue";
  sortBy?: CardSortField;
  order?: SortOrder;
  limit?: number;
  offset?: number;
}

export function searchCards(params: CardSearchParams): Promise<CardSearchResult> {
  const qs = new URLSearchParams();
  if (params.q) qs.set("q", params.q);
  if (params.theme) qs.set("theme", params.theme);
  if (params.rarity) qs.set("rarity", params.rarity);
  if (params.series) qs.set("series", params.series);
  if (params.priceMin !== undefined) qs.set("price_min", String(params.priceMin));
  if (params.priceMax !== undefined) qs.set("price_max", String(params.priceMax));
  if (params.trend) qs.set("trend", params.trend);
  if (params.withImage !== undefined) qs.set("with_image", String(params.withImage));
  if (params.withListings !== undefined)
    qs.set("with_listings", String(params.withListings));
  if (params.language) qs.set("language", params.language);
  if (params.sortBy) qs.set("sort_by", params.sortBy);
  if (params.order) qs.set("order", params.order);
  if (params.limit !== undefined) qs.set("limit", String(params.limit));
  if (params.offset !== undefined) qs.set("offset", String(params.offset));
  return apiFetch<CardSearchResult>(`/api/cards?${qs.toString()}`);
}

export function fetchCardThemes(): Promise<{ themes: CardTheme[] }> {
  return apiFetch<{ themes: CardTheme[] }>("/api/cards/themes");
}

export function fetchCardFilters(): Promise<CardFilterValues> {
  return apiFetch<CardFilterValues>("/api/cards/filters");
}

export function fetchTrendingCards(params: {
  direction?: "hausse" | "baisse";
  priceMin?: number;
  priceMax?: number;
  theme?: string;
  limit?: number;
}): Promise<{
  direction: string;
  count: number;
  cartes: CatalogCard[];
  source_note: string;
}> {
  const qs = new URLSearchParams();
  if (params.direction) qs.set("direction", params.direction);
  if (params.priceMin !== undefined) qs.set("price_min", String(params.priceMin));
  if (params.priceMax !== undefined) qs.set("price_max", String(params.priceMax));
  if (params.theme) qs.set("theme", params.theme);
  if (params.limit !== undefined) qs.set("limit", String(params.limit));
  return apiFetch(`/api/cards/trending?${qs.toString()}`);
}

export interface CardTrendHistory {
  points: number;
  jours_couverts: number;
  variation_pct: number | null;
  pente_eur_par_jour: number | null;
  r2: number | null;
  fiabilite: "insuffisant" | "faible" | "moyenne" | "bonne";
  avertissement: string;
}

export interface CardProjection {
  horizon_jours: number;
  // null tant que l'historique est insuffisant. C'est voulu : un prix
  // projete sur deux releves serait un chiffre invente.
  prix_projete_eur: number | null;
  fiabilite: string;
  avertissement: string;
}

export interface CatalogCardDetail extends CatalogCard {
  themes_detail: {
    slug: string;
    label: string;
    description: string;
    famille: string;
  }[];
  history: { captured_on: string; price_eur: number }[];
  trend_history: CardTrendHistory;
  projection: CardProjection;
  /** Dans « Ma liste » : le budget, ou null si la carte n'est pas suivie. */
  suivi: { prix_max: number | null } | null;
  /** Dans « Ma collection » : combien d'exemplaires. */
  collection?: { exemplaires: number };
  /** Toutes les versions du même code : ordinaire, parallèles, manga. */
  versions?: VersionDeCarte[];
  /** Ce qu'un connaisseur dirait de la carte, et la page de son personnage s'il en a une. */
  analyse?: { raisons: RaisonIdee[]; avis: string | null; personnage?: { nom: string; slug: string } | null };
}

export interface VersionDeCarte {
  id: number;
  display_name: string;
  rang: number;
  nature: string;
  price_eur: number | null;
  image_url: string | null;
  exemplaires: number;
  suivie: boolean;
  actuelle: boolean;
}

export function fetchCardDetail(
  cardId: number,
  horizonJours = 30
): Promise<CatalogCardDetail> {
  return apiFetch<CatalogCardDetail>(
    `/api/cards/${cardId}?horizon_jours=${horizonJours}`
  );
}

export function triggerCardImageEnrichment(
  limit = 40
): Promise<{ examined: number; found: number; not_found: number }> {
  return apiFetch(`/api/admin/enrich-card-images?limit=${limit}`, { method: "POST" });
}

export function triggerThemeRecompute(): Promise<{ examined: number; updated: number }> {
  return apiFetch("/api/admin/recompute-card-themes", { method: "POST" });
}

export function triggerPriceSnapshot(): Promise<{
  captured_on: string;
  examined: number;
  created: number;
  updated: number;
}> {
  return apiFetch("/api/admin/snapshot-card-prices", { method: "POST" });
}

// ---------------------------------------------------------------------------
// Le pont entre les deux moitiés : les annonces en vente pour une carte du
// catalogue. On repère une carte, on voit s'il y a quelque chose à prendre
// maintenant, sans retourner fouiller le dashboard.
// ---------------------------------------------------------------------------

export interface CardListing {
  id: number;
  source: ListingSource | null;
  title: string;
  url: string;
  price_eur: number;
  shipping_eur: number | null;
  total_eur: number;
  total_detail?: PurchaseCostDetail | null;
  alerte?: string | null;
  non_comparable?: string | null;
  deal_score: number | null;
  margin_net_eur: number | null;
  savings_eur?: number | null;
  margin_ratio: number | null;
  condition_tier: string | null;
  quality_text_score: number | null;
  quality_vision_score: number | null;
  seller_username: string | null;
  seller_reliability_score: number | null;
  vendeur_connu?: boolean;
  texte_informatif?: boolean;
  // Photos du VENDEUR : l'exemplaire réellement en vente, avec son centrage,
  // ses bords et son état. C'est ce qu'on regarde avant d'acheter.
  photo_urls: string[];
  price_match_confidence: string | null;
  first_seen_at: string | null;
}

export interface CardListingsResult {
  card_id: number;
  display_name: string;
  reference_price_eur: number | null;
  count: number;
  listings: CardListing[];
}

export function fetchCardListings(
  cardId: number,
  limit = 20
): Promise<CardListingsResult> {
  return apiFetch<CardListingsResult>(`/api/cards/${cardId}/listings?limit=${limit}`);
}

// ---------------------------------------------------------------------------
// « Ma liste » : les cartes suivies, et le budget de chacune.
// ---------------------------------------------------------------------------

export interface CarteSuivie extends Partial<Omit<CatalogCard, "id" | "card_code" | "name_slug">> {
  /** null quand la carte a disparu du catalogue (`introuvable`). */
  id: number | null;
  card_code: string | null;
  name_slug: string;
  /** Coût réel maximum, protection acheteur et port compris. */
  prix_max: number | null;
  suivie_depuis: string | null;
  /** Dernière recherche Vinted de la carte (UTC, sans fuseau). */
  derniere_recherche_at: string | null;
  introuvable: boolean;
  annonces: {
    nombre: number;
    dans_le_budget: number;
    moins_chere: {
      id: number;
      title: string;
      url: string;
      source: ListingSource;
      cout_eur: number;
      price_eur: number;
      condition_tier: string | null;
    } | null;
  } | null;
}

export function fetchCartesSuivies(): Promise<CarteSuivie[]> {
  return apiFetch<CarteSuivie[]>("/api/suivi");
}

export function suivreCarte(cardId: number, prixMax: number | null): Promise<CarteSuivie> {
  return apiFetch<CarteSuivie>(`/api/suivi/${cardId}`, {
    method: "PUT",
    body: JSON.stringify({ prix_max: prixMax }),
  });
}

/** Bilan de la dernière recherche Vinted des cartes de la liste. */
export interface EtatChasse {
  fin_at: string | null;
  cherchees?: number;
  nouvelles?: number;
  bloque?: boolean;
  erreur?: string;
}

export function fetchEtatChasse(): Promise<EtatChasse> {
  return apiFetch<EtatChasse>("/api/suivi/etat");
}

/** Cherche tout de suite les cartes de la liste sur Vinted, en arrière-plan. */
export function chercherMaListe(): Promise<{ status: string; cartes: number }> {
  return apiFetch<{ status: string; cartes: number }>("/api/suivi/chercher", { method: "POST" });
}

export function nePlusSuivreCarte(cardId: number): Promise<{ status: string }> {
  return apiFetch<{ status: string }>(`/api/suivi/${cardId}`, { method: "DELETE" });
}

// ---------------------------------------------------------------------------
// « Ma collection » : les cartes possédées, leur coût et leur valeur.
// ---------------------------------------------------------------------------

export type Etat = "NM" | "LP" | "MP" | "HP" | "DMG";

export interface ExemplaireCollection {
  id: number;
  prix_paye: number | null;
  etat: Etat | null;
  achetee_le: string | null;
  /** La cote ramenée à l'état ; null si la carte n'a pas de cote. */
  valeur: number | null;
  plus_value: number | null;
}

export interface CarteCollection extends Partial<Omit<CatalogCard, "id">> {
  id: number | null;
  card_code: string | null;
  name_slug: string;
  introuvable: boolean;
  personnage: { nom: string; slug: string } | null;
  exemplaires: ExemplaireCollection[];
  valeur: number;
}

export interface Collection {
  cartes: CarteCollection[];
  // Ce qu'elle compte de chaque personnage apprécié, les plus précieux d'abord.
  par_personnage: { nom: string; slug: string; cartes: number; exemplaires: number; valeur: number }[];
  totaux: {
    exemplaires: number;
    valeur: number;
    paye: number;
    plus_value: number;
    sans_cote: number;
    sans_prix_paye: number;
  };
}

export function fetchCollection(): Promise<Collection> {
  return apiFetch<Collection>("/api/collection");
}

/** Range un exemplaire. Avec `listing_id`, carte, prix et état viennent de l'annonce. */
export function ajouterExemplaire(ajout: {
  card_id?: number;
  listing_id?: number;
  prix_paye?: number | null;
  etat?: Etat | null;
}): Promise<{ exemplaires: number }> {
  return apiFetch<{ exemplaires: number }>("/api/collection", {
    method: "POST",
    body: JSON.stringify(ajout),
  });
}

export function retirerExemplaire(id: number): Promise<{ status: string }> {
  return apiFetch<{ status: string }>(`/api/collection/${id}`, { method: "DELETE" });
}

// ---------------------------------------------------------------------------
// Idées de collection : ce qu'un connaisseur conseillerait, et pourquoi.
// ---------------------------------------------------------------------------

export interface RaisonIdee {
  type: "gout" | "visuel" | "personnage" | "tendance" | "sous-cotee" | "vinted" | "collection";
  texte: string;
}

export interface CarteIdee extends CatalogCard {
  raisons: RaisonIdee[];
  avis: string;
  suivie: boolean;
  variation_7j: number | null;
  variation_30j: number | null;
}

export interface RubriqueIdees {
  cle: string;
  titre: string;
  explication: string;
  cartes: CarteIdee[];
}

export interface IdeeDeCollection {
  slug: string;
  label: string;
  description: string;
  nombre: number;
  deja: number;
  total_eur: number;
  apercu: CatalogCard[];
}

export interface Gouts {
  personnages: string[];
  themes: string[];
  styles: string[];
}

export interface OptionsGouts {
  personnages: { nom: string; calibre: "icone" | "recherche" }[];
  themes: { slug: string; label: string }[];
  styles: { cle: string; label: string }[];
}

/** Un personnage ou un groupe préféré, vu comme une collection à compléter. */
export interface ProjetCollection {
  nature: "personnage" | "theme";
  nom: string;
  slug: string;
  total: number;
  possedees: number;
  manquantes_budget: number;
  cout_budget: number;
  hors_budget: number;
  hors_budget_des: number | null;
  prochaine: (CatalogCard & { suivie: boolean; visuel: string | null }) | null;
}

export interface Idees {
  budget_max: number;
  toutes_langues: boolean;
  cartes_examinees: number;
  rubriques: RubriqueIdees[];
  gouts: Gouts;
  projets: ProjetCollection[];
  themes: IdeeDeCollection[];
}

export function fetchGouts(): Promise<{ gouts: Gouts; options: OptionsGouts }> {
  return apiFetch<{ gouts: Gouts; options: OptionsGouts }>("/api/recommandations/gouts");
}

export function enregistrerGouts(gouts: Gouts): Promise<Gouts> {
  return apiFetch<Gouts>("/api/recommandations/gouts", { method: "PUT", body: JSON.stringify(gouts) });
}

export function fetchIdees(budgetMax: number, toutesLangues = false): Promise<Idees> {
  return apiFetch<Idees>(
    `/api/recommandations?budget_max=${budgetMax}&toutes_langues=${toutesLangues ? "true" : "false"}`
  );
}

export function ecarterIdee(cardId: number): Promise<{ status: string }> {
  return apiFetch<{ status: string }>(`/api/recommandations/ecarter/${cardId}`, { method: "POST" });
}

export function revoirIdeesEcartees(): Promise<{ status: string; remises: number }> {
  return apiFetch<{ status: string; remises: number }>("/api/recommandations/ecartees", {
    method: "DELETE",
  });
}

// ---------------------------------------------------------------------------
// Une page par personnage apprécié.
// ---------------------------------------------------------------------------

interface PersonnageBase {
  nom: string;
  slug: string;
  calibre: "icone" | "recherche";
  cartes: number;
  belles: number;
  prix_min: number | null;
  prix_max: number | null;
  possedees: number;
  belles_possedees: number;
}

export interface PersonnageResume extends PersonnageBase {
  // Le prix de sa belle version la moins chère.
  belles_des: number | null;
  // Ses belles versions qui manquent et restent à moins de 20 €, et leur coût.
  belles_a_petit_prix: number;
  cout_belles_a_petit_prix: number;
  en_vente: number;
  aime: boolean;
  image_url: string | null;
}

export interface ConseilPersonnage {
  slug: string;
  nom: string;
  calibre: "icone" | "recherche";
  image_url: string | null;
  raison: string;
}

export interface CartePersonnage extends CatalogCard {
  version: string;
  visuel: string | null;
  belle: boolean;
  exemplaires: number;
  suivie: boolean;
  variation_7j: number | null;
  variation_30j: number | null;
  ratio_semblables: number | null;
  // Combien d'annonces la vendent en ce moment (Vinted, eBay).
  en_vente: number;
}

// Une annonce en vente pour l'une de ses cartes, avec la carte qu'elle vend.
export interface AnnoncePersonnage extends CardListing {
  card_id: number;
  carte: Pick<
    CartePersonnage,
    "id" | "display_name" | "card_code" | "version" | "visuel" | "price_eur" | "image_url" | "exemplaires" | "suivie"
  >;
}

export interface PagePersonnage extends PersonnageBase {
  aime: boolean;
  conseils: { cle: string; titre: string; texte: string; carte: CartePersonnage }[];
  annonces: AnnoncePersonnage[];
  paliers: { cle: string; titre: string; explication: string; cartes: CartePersonnage[] }[];
}

export function fetchPersonnages(
  toutesLangues = false
): Promise<{ personnages: PersonnageResume[]; par_qui_commencer: ConseilPersonnage[] }> {
  return apiFetch(`/api/personnages?toutes_langues=${toutesLangues ? "true" : "false"}`);
}

export function fetchPersonnage(slug: string, toutesLangues = false): Promise<PagePersonnage> {
  return apiFetch<PagePersonnage>(
    `/api/personnages/${encodeURIComponent(slug)}?toutes_langues=${toutesLangues ? "true" : "false"}`
  );
}

// Les personnages de mes goûts et les fiches de toutes leurs cartes (filtre du radar).
export function fetchCartesDeMesPersonnages(): Promise<{ personnages: string[]; card_ids: number[] }> {
  return apiFetch("/api/personnages/mes-cartes");
}

// Suit d'un coup ses belles versions manquantes dans le budget.
export function chasserPersonnage(
  slug: string,
  budgetMax: number,
  toutesLangues = false
): Promise<{ ajoutees: number; cout: number }> {
  return apiFetch(`/api/personnages/${encodeURIComponent(slug)}/chasse`, {
    method: "POST",
    body: JSON.stringify({ budget_max: budgetMax, toutes_langues: toutesLangues }),
  });
}

// ---------------------------------------------------------------------------
// CardNexus : une deuxième référence de prix, et des ventes conclues.
// ---------------------------------------------------------------------------

export interface AvisCardNexus {
  configure: boolean;
  trouve?: boolean;
  raison?: string;
  nom?: string;
  extension?: string;
  url?: string;
  europe?: {
    plus_bas: number | null;
    annonces: number;
    plus_bas_langue: number | null;
    annonces_langue: number;
    cardmarket?: { low?: number; mid?: number; marketValue?: number };
  };
  ventes_30j?: number;
  ventes_plus?: boolean;
  ventes_mediane?: number | null;
}

export function fetchAvisCardNexus(cardId: number): Promise<AvisCardNexus> {
  return apiFetch<AvisCardNexus>(`/api/cards/${cardId}/cardnexus`);
}

// La page CardNexus d'une carte (sa version exacte si elle est au catalogue).
export function fetchLienCardNexus(c: { cardId: number | null; code: string | null; nom: string }): Promise<{ url: string | null }> {
  const qs = new URLSearchParams();
  if (c.cardId != null) qs.set("card_id", String(c.cardId));
  if (c.code) qs.set("code", c.code);
  if (c.nom) qs.set("texte", c.nom.slice(0, 120));
  return apiFetch(`/api/cards/cardnexus-lien?${qs.toString()}`);
}

// ---------------------------------------------------------------------------
// Catalogue par set, scanner, et mise à jour des prix à la demande.
// ---------------------------------------------------------------------------

export interface ResumeSet {
  code: string;
  nom: string | null;
  cartes: number;
  chiffrees: number;
  francaises: number;
  prix_min: number | null;
  prix_max: number | null;
  valeur_totale: number;
  image_url: string | null;
  mise_a_jour_possible: boolean;
}

export interface CarteDeSet extends CatalogCard {
  version: string;
}

export interface DetailSet extends ResumeSet {
  liste: CarteDeSet[];
}

export function fetchSets(): Promise<ResumeSet[]> {
  return apiFetch<ResumeSet[]>("/api/sets");
}

export function fetchSet(code: string): Promise<DetailSet> {
  return apiFetch<DetailSet>(`/api/sets/${encodeURIComponent(code)}`);
}

export interface EtatDesPrix {
  en_cours: boolean;
  progression: {
    etape: "noms" | "prix" | "fini" | "echec" | null;
    faites: number;
    total: number;
    serie: string | null;
    set: string | null;
    debut: string | null;
    fin: string | null;
    erreur: string | null;
  };
  prix_mis_a_jour_le: string | null;
}

export function fetchEtatDesPrix(): Promise<EtatDesPrix> {
  return apiFetch<EtatDesPrix>("/api/prix/etat");
}

export function mettreAJourLesPrix(set?: string): Promise<{ lance: boolean; deja_en_cours: boolean }> {
  return apiFetch(`/api/prix/mettre-a-jour${set ? `?set=${encodeURIComponent(set)}` : ""}`, { method: "POST" });
}

export interface CandidatScan extends CatalogCard {
  version: string;
  rang: number;
  probable?: boolean;
}

export interface ResultatScan {
  code: string | null;
  codes_lus: string[];
  candidats: CandidatScan[];
  lu?: { code: string; nom: string; langue: string; version: string; confiance: string };
}

export function fetchEtatScanner(): Promise<{ lecture_ia: boolean }> {
  return apiFetch("/api/scanner/etat");
}

export function scannerTexte(texte: string): Promise<ResultatScan> {
  return apiFetch<ResultatScan>("/api/scanner/texte", { method: "POST", body: JSON.stringify({ texte }) });
}

export function scannerPhoto(image: string): Promise<ResultatScan> {
  return apiFetch<ResultatScan>("/api/scanner/photo", { method: "POST", body: JSON.stringify({ image }) });
}
