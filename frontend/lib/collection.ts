import { apiFetch, apiRequest } from "./api";

export interface CardSet {
  id: string;
  name: string;
  code: string | null;
  series_name: string | null;
  logo_url: string | null;
  symbol_url: string | null;
  release_date: string | null;
  count_official: number;
  count_total: number;
  owned_count: number;
}

export interface Card {
  id: string;
  local_id: string;
  name: string;
  image: string | null;
  rarity: string | null;
  variants: string[];
  price_eur: number | null;
  price_reverse_eur: number | null;
  price_low_eur: number | null;
  avg30_eur: number | null;
  trend_30d_percent: number | null;
  price_checked_at: string | null;
  set: { id: string; name: string; code: string | null; count_official: number };
}

export interface CatalogCard extends Card {
  owned: number;
  wished: boolean;
}

export type Variant = "normal" | "holo" | "reverse" | "firstEdition";
export type Condition = "MT" | "NM" | "EX" | "GD" | "LP" | "PL" | "PO";

export const VARIANTS: { value: Variant; label: string }[] = [
  { value: "normal", label: "Standard" },
  { value: "reverse", label: "Reverse" },
  { value: "holo", label: "Holo" },
  { value: "firstEdition", label: "1ère édition" },
];

export const CONDITIONS: { value: Condition; label: string }[] = [
  { value: "MT", label: "Mint" },
  { value: "NM", label: "Near Mint" },
  { value: "EX", label: "Excellent" },
  { value: "GD", label: "Bon" },
  { value: "LP", label: "Légèrement joué" },
  { value: "PL", label: "Joué" },
  { value: "PO", label: "Abîmé" },
];

export const LANGUAGES: { value: string; label: string }[] = [
  { value: "fr", label: "Français" },
  { value: "en", label: "Anglais" },
  { value: "jp", label: "Japonais" },
  { value: "de", label: "Allemand" },
  { value: "it", label: "Italien" },
  { value: "es", label: "Espagnol" },
  { value: "pt", label: "Portugais" },
  { value: "kr", label: "Coréen" },
  { value: "cn", label: "Chinois" },
];

export interface CollectionItem {
  id: number;
  variant: Variant;
  condition: Condition;
  language: string;
  quantity: number;
  purchase_price_eur: number | null;
  manual_value_eur: number | null;
  notes: string | null;
  for_sale: boolean;
  asking_price_eur: number | null;
  created_at: string;
  unit_value_eur: number | null;
  card: Card;
}

export interface Collection {
  protected: boolean;
  summary: {
    total_value_eur: number;
    cards_count: number;
    distinct_count: number;
    unpriced_count: number;
    invested_eur: number | null;
    gain_eur: number | null;
    trend_30d_eur: number | null;
    for_sale_count: number;
  };
  items: CollectionItem[];
}

export interface Offer {
  id: number;
  source: "vinted" | "ebay";
  title: string;
  url: string;
  photo_url: string | null;
  price_eur: number;
  shipping_eur: number;
  total_eur: number;
  last_seen_at: string;
}

export interface CardDetail extends Card {
  items: CollectionItem[];
  wish: { id: number; max_price_eur: number | null } | null;
  offers: Offer[];
  search_query: string;
}

export interface SaleKit {
  title: string;
  description: string;
  reference_eur: number | null;
  prices: { speed: "rapide" | "marche" | "patient"; price_eur: number }[];
}

export interface Sale {
  id: number;
  variant: Variant;
  condition: Condition;
  quantity: number;
  unit_price_eur: number;
  fees_eur: number;
  platform: string | null;
  sold_at: string;
  profit_eur: number | null;
  card: Card;
}

export interface Sales {
  revenue_eur: number;
  profit_eur: number;
  profit_unknown_count: number;
  sales: Sale[];
}

export interface Binder {
  id: number;
  name: string;
  color: string;
  kind: "free" | "set";
  set_id: string | null;
  include_secret: boolean;
  pockets: 4 | 9 | 12;
  filled_count: number;
  total_count: number;
  value_eur: number;
  covers: string[];
}

export interface Pocket {
  position: number;
  owned: boolean;
  variant: Variant | null;
  value_eur: number | null;
  card: Card;
}

export interface BinderDetail extends Binder {
  slots: Pocket[];
  unfiled_count: number;
}

export interface OwnedCopy {
  variant: Variant;
  quantity: number;
  value_eur: number | null;
  card: Card;
}

export interface Wish {
  id: number;
  max_price_eur: number | null;
  ceiling_eur: number | null;
  last_hunted_at: string | null;
  card: Card;
  offers: Offer[];
  good_offers_count: number;
}

const send = <T,>(method: string, path: string, body?: unknown) =>
  apiFetch<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

// --- Catalogue ---
export interface SetList {
  status: { sets: number; sets_synced: number; cards: number; cards_priced: number };
  sets: CardSet[];
}
export interface SetDetail extends Omit<CardSet, "owned_count"> {
  refreshing_prices: boolean;
  cards: CatalogCard[];
}
export const fetchSets = () => apiFetch<SetList>("/api/catalog/sets");
export const fetchSet = (id: string) =>
  apiFetch<SetDetail>(`/api/catalog/sets/${encodeURIComponent(id)}`);
export const searchCatalog = (q: string) =>
  apiFetch<CatalogCard[]>(`/api/catalog/search?q=${encodeURIComponent(q)}`);
export const fetchCard = (id: string) =>
  apiFetch<CardDetail>(`/api/catalog/cards/${encodeURIComponent(id)}`);

// --- Collection ---
export type NewItem = Pick<CollectionItem, "variant" | "condition" | "language" | "quantity"> &
  Partial<Pick<CollectionItem, "purchase_price_eur" | "manual_value_eur" | "notes">>;
export const fetchCollection = () => apiFetch<Collection>("/api/collection");
export const addItem = (card_id: string, item: NewItem) =>
  send<CollectionItem>("POST", "/api/collection", { card_id, ...item });
export const quickAdd = (card_id: string, delta: 1 | -1) =>
  send<{ owned: number }>("POST", "/api/collection/quick", { card_id, delta });
export const updateItem = (id: number, patch: Partial<Omit<CollectionItem, "id" | "card">>) =>
  send<CollectionItem>("PATCH", `/api/collection/${id}`, patch);
export const deleteItem = (id: number) => send<void>("DELETE", `/api/collection/${id}`);
export const importCsv = (csv: string) =>
  send<{ added: number; errors: string[] }>("POST", "/api/collection/import", { csv });
export const exportCsv = async () => (await apiRequest("/api/collection/export.csv")).blob();

// --- Vente ---
export const fetchSaleKit = (id: number) => apiFetch<SaleKit>(`/api/collection/${id}/sale-kit`);
export const sellItem = (
  id: number,
  sale: { quantity: number; unit_price_eur: number; fees_eur: number; platform: string | null }
) => send<Sale>("POST", `/api/collection/${id}/sell`, sale);
export const fetchSales = () => apiFetch<Sales>("/api/collection/sales");
export const cancelSale = (id: number) => send<void>("DELETE", `/api/collection/sales/${id}`);

// --- Classeurs ---
export type NewBinder = Pick<Binder, "name" | "color" | "kind" | "set_id" | "include_secret" | "pockets">;
export const fetchBinders = () =>
  apiFetch<{ binders: Binder[]; unfiled_count: number }>("/api/binders");
export const fetchBinder = (id: number) => apiFetch<BinderDetail>(`/api/binders/${id}`);
export const createBinder = (binder: NewBinder) => send<Binder>("POST", "/api/binders", binder);
export const updateBinder = (
  id: number,
  patch: Partial<Pick<Binder, "name" | "color" | "include_secret" | "pockets">>
) => send<Binder>("PATCH", `/api/binders/${id}`, patch);
export const deleteBinder = (id: number) => send<void>("DELETE", `/api/binders/${id}`);
export const fetchCopies = (everything: boolean) =>
  apiFetch<OwnedCopy[]>(`/api/binders/unfiled?everything=${everything}`);
export const placeCard = (id: number, position: number, card_id: string, variant: Variant) =>
  send<void>("PUT", `/api/binders/${id}/slots`, { position, card_id, variant });
export const clearPocket = (id: number, position: number) =>
  send<void>("DELETE", `/api/binders/${id}/slots/${position}`);
export const moveCard = (id: number, source: number, target: number) =>
  send<void>("POST", `/api/binders/${id}/move`, { source, target });
export type FillOrder = "set" | "value" | "name";
export const fillBinder = (id: number, order: FillOrder) =>
  send<{ placed: number }>("POST", `/api/binders/${id}/fill?order=${order}`);

// --- Recherches ---
export const fetchWishlist = () =>
  apiFetch<{ alerts_enabled: boolean; entries: Wish[] }>("/api/wishlist");
export const addWish = (card_id: string, max_price_eur: number | null) =>
  send<{ id: number }>("POST", "/api/wishlist", { card_id, max_price_eur });
export const deleteWish = (id: number) => send<void>("DELETE", `/api/wishlist/${id}`);
