import { apiFetch, apiRequest, type RadarStatus } from "./api";

export interface CardSet {
  id: string;
  code: string | null;
  name: string;
  family: "booster" | "extra" | "deck" | "promo";
  /** « en » : cette extension n'est jamais sortie en français. */
  language: "fr" | "en";
  count_total: number;
  /** Sans les versions rares (alternatives, SP, manga…). */
  count_base: number;
  owned_count: number;
  cover: string | null;
  /** Vide pour les promos et sans assez de prix ; absent des copies plus anciennes. */
  profit?: Profit | null;
}

/** Ce que valent les cartes d'un display, ou d'un deck, neuf face à son prix. */
export interface Profit {
  /** Valeur des cartes pour 100 € dépensés, 100 au plus. */
  score: number;
  verdict: "rentable" | "cher_rentable" | "accessible" | "pas_rentable";
  price_eur: number;
  value_eur: number;
  /** Display : la moitié rend moins. */
  typical_eur?: number;
  /** Display : combien sur cent remboursent leur prix. */
  repaid_percent?: number;
  /** Deck : le booster offert, « op11 », ou trois versions alternatives. */
  gift?: string | null;
  gift_eur?: number;
}

export type Version =
  | "normale" | "reedition" | "alternative" | "speciale" | "tresor" | "wanted" | "manga" | "manga_rouge";

export interface Card {
  id: string;
  code: string;
  name: string;
  character: string | null;
  image: string | null;
  rarity: string | null;
  version: Version;
  category: string | null;
  colors: string[];
  types: string[];
  cost: number | null;
  power: number | null;
  rare: boolean;
  price_eur: number | null;
  price_low_eur: number | null;
  avg30_eur: number | null;
  price_asia_eur: number | null;
  trend_30d_percent: number | null;
  /** Identifiant de la fiche Cardmarket. */
  product_id: number | null;
  set: { id: string; code: string | null; name: string; language: "fr" | "en"; position: number };
}

export interface CatalogCard extends Card {
  owned: number;
  wished: boolean;
}

export type Condition = "MT" | "NM" | "EX" | "GD" | "LP" | "PL" | "PO";

/** Absente pour la version normale : inutile de l'écrire partout. */
export const VERSION_LABELS: Partial<Record<Version, string>> = {
  reedition: "Réédition",
  alternative: "Alternative",
  speciale: "SP",
  tresor: "Treasure Rare",
  wanted: "Wanted",
  manga: "Manga",
  manga_rouge: "Manga rouge",
};

export const RARITY_LABELS: Record<string, string> = {
  C: "Commune", UC: "Peu commune", R: "Rare", SR: "Super Rare", SEC: "Secrète",
  L: "Leader", SP: "Spéciale", TR: "Treasure Rare", P: "Promo",
};

/** « OP05-119 Manga » : ce qui distingue deux cartes du même nom. */
export const cardRef = (card: Card) =>
  VERSION_LABELS[card.version] ? `${card.code} ${VERSION_LABELS[card.version]}` : card.code;

/** Adresse de l'image, réduite par app/cartes. */
export const imageUrl = (image: string, large = false) => `/cartes/${large ? "l" : "s"}/${image}.webp`;

export const cardmarketProduct = (id: number) => `https://www.cardmarket.com/fr/OnePiece/Products?idProduct=${id}`;
export const cardmarketUrl = (card: Pick<Card, "product_id" | "code">) =>
  card.product_id ? cardmarketProduct(card.product_id) : cardmarketSearch(card.code);
export const cardmarketSearch = (text: string) =>
  `https://www.cardmarket.com/fr/OnePiece/Products/Search?searchString=${encodeURIComponent(text)}`;

/** Mots qu'un vendeur met dans son titre pour désigner cette version. */
const VERSION_WORDS: Partial<Record<Version, string>> = {
  alternative: "alternative", speciale: "sp", tresor: "treasure", wanted: "wanted", manga: "manga", manga_rouge: "manga",
};
/** Recherche déjà remplie sur Vinted, les plus récentes d'abord. `single` : rayon des cartes à l'unité. */
export function vintedSearch(text: string, maxPrice?: number | null, single = true) {
  const query = new URLSearchParams({ search_text: /one piece/i.test(text) ? text : `one piece ${text}`, order: "newest_first" });
  if (maxPrice) query.set("price_to", String(Math.ceil(maxPrice)));
  return `https://www.vinted.fr/catalog${single ? "/4875" : ""}?${query}`;
}
export const vintedUrl = (card: Pick<Card, "code" | "version">, maxPrice?: number | null) =>
  vintedSearch([card.code, VERSION_WORDS[card.version]].filter(Boolean).join(" "), maxPrice);

/** Tout ce qu'on peut taper pour retrouver une de ses cartes. */
export const searchText = (card: Card) =>
  `${card.code} ${card.code.replace("-", " ")} ${card.name} ${card.set.name} ${card.set.code} ${VERSION_LABELS[card.version] ?? ""} ${card.rarity} ${card.colors.join(" ")}`;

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
  { value: "kr", label: "Coréen" },
  { value: "cn", label: "Chinois" },
];

export interface CollectionItem {
  id: number;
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
  /** Absent sur la fiche d'une carte, qui porte l'emplacement elle-même. */
  place?: Place | null;
  card: Card;
}

export interface Place {
  binder_id: number;
  binder_name: string;
  page: number;
  pocket: number;
}

export interface Mover {
  card_id: string;
  from_eur: number;
  to_eur: number;
  change_eur: number;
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
  history: { day: string; value_eur: number }[];
  movers: Mover[];
  items: CollectionItem[];
}

export interface Offer {
  id: number;
  source: string;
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
  place: Place | null;
  /** Autres versions du même code. */
  versions: CatalogCard[];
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

export type Rule = "rares" | "character" | "color";

export interface Binder {
  id: number;
  name: string;
  color: string;
  /** libre, extension complète, ou automatique (se remplit selon `rule`). */
  kind: "free" | "set" | "auto";
  set_id: string | null;
  include_versions: boolean;
  rule: Rule | null;
  rule_value: string | null;
  pockets: 4 | 9 | 12;
  filled_count: number;
  total_count: number;
  value_eur: number;
  covers: (string | null)[];
}

export interface BinderSuggestions {
  rares: number;
  characters: { value: string; count: number }[];
  colors: { value: string; count: number }[];
}

export interface Pocket {
  position: number;
  owned: boolean;
  copies: number;
  value_eur: number | null;
  card: Card;
}

export interface BinderDetail extends Binder {
  slots: Pocket[];
  unfiled_count: number;
}

export interface OwnedCopy {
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

export const send = <T,>(method: string, path: string, body?: unknown) =>
  apiFetch<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

// --- Catalogue ---
export interface SetList {
  status: { sets: number; cards: number; cards_priced: number; prices_at: string | null };
  sets: CardSet[];
}
/** Un produit neuf de l'extension, tel que Cardmarket le vend. */
export interface Sealed {
  product_id: number;
  kind: "booster" | "display" | "deck" | "blister" | "carton";
  /** Édition d'Asie, cotée à part. */
  asian: boolean;
  /** Tendance, et offre la moins chère. */
  price_eur: number | null;
  price_low_eur: number | null;
}
export interface SetDetail extends Omit<CardSet, "owned_count" | "cover"> {
  cards: CatalogCard[];
  /** Absents des copies plus anciennes. */
  sealed?: Sealed[];
  prices_at?: string | null;
}
export const fetchSets = () => apiFetch<SetList>("/api/catalog/sets");
export const fetchSet = (id: string) =>
  apiFetch<SetDetail>(`/api/catalog/sets/${encodeURIComponent(id)}`);
/** Un personnage ou un équipage, avec ton avancement. */
export interface Group {
  /** Équipages seulement : ce qui les désigne dans une adresse. */
  key?: string;
  name: string;
  cards: number;
  owned: number;
  /** Belles versions : alternatives, SP, manga… */
  rares: number;
  rares_owned: number;
  cover: string | null;
  /** Celles qui te manquent : la moins chère, et combien coûtent 20 € au plus. */
  rare_from_eur: number | null;
  rares_cheap: number;
}
export interface GroupDetail {
  name: string;
  cards: CatalogCard[];
}
export const fetchGroups = () => apiFetch<{ characters: Group[]; crews: Group[] }>("/api/catalog/explore");
export const fetchCharacter = (name: string) =>
  apiFetch<GroupDetail>(`/api/catalog/explore/character?name=${encodeURIComponent(name)}`);
export const fetchCrew = (key: string) =>
  apiFetch<GroupDetail>(`/api/catalog/explore/crew?key=${encodeURIComponent(key)}`);
/** `yours` : cartes de ce personnage que tu as déjà. */
export type Idea = CatalogCard & { yours?: number };
export interface IdeaSection {
  key: "mine" | "famous" | "falling" | "rising" | "more";
  cards: Idea[];
}
export interface Ideas {
  sections: IdeaSection[];
  /** Dernière lecture des prix ; absent des copies plus anciennes. */
  prices_at?: string | null;
  /** Toutes les cartes de ce prix ont été vues : le tirage recommence. */
  restarted?: boolean;
}
/** De belles cartes entre deux prix, sans celles de `seen`. */
export const fetchIdeas = (low: number, high: number | null, seen: string[]) =>
  send<Ideas>("POST", "/api/catalog/ideas", { low, high, seen });
/** Relit les prix Cardmarket ; rend le nombre de prix qui ont changé. */
export const refreshPrices = () => send<{ changed: number; prices_at: string | null }>("POST", "/api/catalog/prices/refresh");
export const characterUrl = (name: string) => `/personnages/fiche?nom=${encodeURIComponent(name)}`;
export const searchCatalog = (q: string) =>
  apiFetch<CatalogCard[]>(`/api/catalog/search?q=${encodeURIComponent(q)}`);
export const fetchCard = (id: string) =>
  apiFetch<CardDetail>(`/api/catalog/cards/${encodeURIComponent(id)}`);

// --- Collection ---
export type NewItem = Pick<CollectionItem, "condition" | "language" | "quantity"> &
  Partial<Pick<CollectionItem, "purchase_price_eur" | "manual_value_eur" | "notes">>;
export const fetchCollection = () => apiFetch<Collection>("/api/collection");
export const updateItem = (id: number, patch: Partial<Omit<CollectionItem, "id" | "card">>) =>
  send<CollectionItem>("PATCH", `/api/collection/${id}`, patch);
export const deleteItem = (id: number) => send<void>("DELETE", `/api/collection/${id}`);

/** Une ligne du fichier importé, avec la carte proposée par le serveur. */
export interface ImportRow extends NewItem {
  line: number;
  label: string;
  status: "ok" | "check" | "unknown";
  reason: string | null;
  card_id: string | null;
  options: string[];
  for_sale: boolean;
  asking_price_eur: number | null;
}
export const previewImport = (csv: string) =>
  send<{ rows: ImportRow[]; cards: Record<string, Card> }>("POST", "/api/collection/import/preview", { csv });
export const importRows = (rows: ImportRow[]) =>
  send<{ added: number }>("POST", "/api/collection/import", {
    rows: rows.map(({ line, label, status, reason, options, ...row }) => row),
  });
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
export type NewBinder = Pick<Binder, "name" | "color" | "kind" | "set_id" | "include_versions" | "rule" | "rule_value" | "pockets">;
export const fetchBinders = () =>
  apiFetch<{ binders: Binder[]; unfiled_count: number }>("/api/binders");
export const fetchBinder = (id: number) => apiFetch<BinderDetail>(`/api/binders/${id}`);
export const fetchSuggestions = () => apiFetch<BinderSuggestions>("/api/binders/suggestions");
export const createBinder = (binder: NewBinder) => send<Binder>("POST", "/api/binders", binder);
export const updateBinder = (
  id: number,
  patch: Partial<Pick<Binder, "name" | "color" | "include_versions" | "pockets">>
) => send<Binder>("PATCH", `/api/binders/${id}`, patch);
export const deleteBinder = (id: number) => send<void>("DELETE", `/api/binders/${id}`);
export const fetchCopies = (everything: boolean) =>
  apiFetch<OwnedCopy[]>(`/api/binders/unfiled?everything=${everything}`);
export const placeCard = (id: number, position: number, card_id: string) =>
  send<void>("PUT", `/api/binders/${id}/slots`, { position, card_id });
export const clearPocket = (id: number, position: number) =>
  send<void>("DELETE", `/api/binders/${id}/slots/${position}`);
export const moveCard = (id: number, source: number, target: number) =>
  send<void>("POST", `/api/binders/${id}/move`, { source, target });
export type FillOrder = "set" | "value" | "name";
export const fillBinder = (id: number, order: FillOrder, rule: Rule | null, rule_value: string | null) =>
  send<{ placed: number }>("POST", `/api/binders/${id}/fill`, { order, rule, rule_value });

// --- Recherches ---
export interface Wishlist {
  alerts_enabled: boolean;
  radar: RadarStatus;
  entries: Wish[];
}
export const fetchWishlist = () => apiFetch<Wishlist>("/api/wishlist");
export const deleteWish = (id: number) => send<void>("DELETE", `/api/wishlist/${id}`);

// --- Vérifier une annonce ---
export interface Check {
  url: string | null;
  title: string;
  asked_eur: number | null;
  codes: string[];
  version: Version | null;
  /** Une seule carte possible : inutile de demander laquelle. */
  certain: boolean;
  /** L'annonce avoue une copie, regroupe plusieurs cartes, ou parle d'une version asiatique. */
  fake: boolean;
  lot: boolean;
  asian: boolean;
  cards: (CatalogCard & { place: Place | null })[];
}
export const checkListing = (text: string) => send<Check>("POST", "/api/check", { text });
