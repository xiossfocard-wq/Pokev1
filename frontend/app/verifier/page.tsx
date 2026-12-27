"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CardSheet from "@/components/CardSheet";
import CardTile, { CardImage, CountBadge, gridClass } from "@/components/CardTile";
import Icon from "@/components/Icon";
import PageHeader from "@/components/PageHeader";
import { SEARCH_SECTIONS } from "@/components/Sections";
import { toast } from "@/components/Toaster";
import { Button, ErrorNote, Field, inputClass } from "@/components/ui";
import { cardmarketUrl, cardRef, checkListing, vintedUrl, type Card, type Check } from "@/lib/collection";
import { errorText, eur, eurShort, parseEur } from "@/lib/format";
import { judge, type Verdict } from "@/lib/verdict";

/** « Elle vaut combien, cette annonce ? » : on colle ou on partage une annonce Vinted. */
export default function CheckPage() {
  const [text, setText] = useState("");
  const [result, setResult] = useState<Check | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [price, setPrice] = useState("");
  const [shipping, setShipping] = useState("");
  const [open, setOpen] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function check(raw: string) {
    const asked = raw.trim();
    if (asked.length < 3) return;
    setBusy(true);
    setError(null);
    try {
      const found = await checkListing(asked);
      setResult(found);
      setChosen(found.certain || found.cards.length === 1 ? found.cards[0].id : null);
      setPrice(found.asked_eur === null ? "" : found.asked_eur.toLocaleString("fr-FR", { useGrouping: false }));
      setShipping("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  // « Partager » depuis Vinted vers l'app installée (voir share_target du
  // manifeste) : l'annonce arrive dans l'adresse.
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const shared = ["title", "text", "url"].flatMap((name) => query.get(name) ?? []).join(" ").trim();
    if (!shared) return;
    window.history.replaceState(null, "", "/verifier");
    setText(shared);
    check(shared);
  }, []);

  async function paste() {
    try {
      const copied = await navigator.clipboard.readText();
      setText(copied);
      check(copied);
    } catch {
      toast("Collage refusé par le navigateur : appuie longuement dans le champ");
    }
  }

  const card = result?.cards.find((c) => c.id === chosen);
  return (
    <>
      <PageHeader title="Recherche" sections={SEARCH_SECTIONS} />
      <main className="mx-auto max-w-2xl space-y-5 px-4 py-5">
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            check(text);
          }}
        >
          <Field label="Lien ou titre d'une annonce Vinted">
            <textarea
              value={text}
              rows={2}
              maxLength={2000}
              onChange={(e) => setText(e.target.value)}
              placeholder="https://www.vinted.fr/items/… ou « Luffy OP05-119 manga 45 € »"
              className={`${inputClass} h-auto resize-none py-2`}
            />
          </Field>
          <div className="flex gap-2">
            <Button onClick={paste} disabled={busy}>Coller</Button>
            <Button type="submit" tone="primary" className="flex-1" disabled={busy || text.trim().length < 3}>
              {busy ? "Lecture…" : "Vérifier"}
            </Button>
          </div>
        </form>

        {error && <ErrorNote>{error}</ErrorNote>}

        {!result && !busy && (
          <div className="space-y-2 rounded-lg border border-line-strong bg-card p-4 text-[15px] leading-relaxed text-ink-soft">
            <p className="font-bold text-ink">Le plus rapide, depuis Vinted</p>
            <p>
              Sur l&apos;annonce, touche « Partager » puis Berry : la carte, sa cote et le verdict s&apos;affichent. Il faut
              d&apos;abord avoir installé l&apos;app sur ton téléphone (menu de Chrome, « Ajouter à l&apos;écran
              d&apos;accueil »).
            </p>
          </div>
        )}

        {result && (
          <section className="space-y-4" aria-live="polite">
            <Warnings check={result} />
            {card ? (
              <>
                <Judgement
                  card={card}
                  asian={result.asian}
                  price={price}
                  shipping={shipping}
                  onPrice={setPrice}
                  onShipping={setShipping}
                />
                <div className="rounded-lg border border-line-strong bg-card p-3">
                  <div className="flex gap-3">
                    <button type="button" onClick={() => setOpen(card)} aria-label={`Fiche de ${card.name}`} className="w-24 shrink-0">
                      <CardImage key={card.id} card={card} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <h2 className="font-bold leading-tight text-ink">{card.name}</h2>
                      <p className="text-[13px] text-ink-soft">{cardRef(card)}</p>
                      <p className="text-[13px] text-ink-soft">{card.set.name}</p>
                      {card.owned > 0 && (
                        <p className="mt-1.5 text-[15px] text-good">
                          <span className="font-bold">Tu l&apos;as déjà{card.owned > 1 && ` en ${card.owned} exemplaires`}.</span>
                          {card.place && ` ${card.place.binder_name}, page ${card.place.page}.`}
                        </p>
                      )}
                      {card.wished && <p className="mt-1.5 text-[15px] font-bold text-sea">Tu la cherches.</p>}
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <Button onClick={() => setOpen(card)}>Voir la fiche</Button>
                    <Button onClick={() => setChosen(null)}>Ce n&apos;est pas elle</Button>
                  </div>
                </div>
                <p className="flex flex-wrap gap-x-5 text-[15px]">
                  {result.url && <Out href={result.url}>Ouvrir l&apos;annonce</Out>}
                  <Out href={vintedUrl(card)}>Les autres sur Vinted</Out>
                  <Out href={cardmarketUrl(card)}>Cardmarket</Out>
                </p>
              </>
            ) : result.cards.length > 0 ? (
              <>
                <div>
                  <h2 className="font-display text-xl text-ink">Laquelle est-ce ?</h2>
                  <p className="text-[15px] text-ink-soft">
                    {result.codes.length === 1
                      ? `${result.codes[0]} existe en plusieurs versions : compare avec la photo.`
                      : result.codes.length > 1
                      ? "L'annonce cite plusieurs cartes."
                      : "Pas de code dans l'annonce : voici les plus probables."}
                  </p>
                </div>
                <div className={gridClass}>
                  {result.cards.map((c) => (
                    <CardTile
                      key={c.id}
                      card={c}
                      price={c.price_eur === null ? null : eurShort(c.price_eur)}
                      corner={c.owned > 0 && <CountBadge>{c.owned}</CountBadge>}
                      onClick={() => setChosen(c.id)}
                    />
                  ))}
                </div>
                <p className="text-[15px] text-ink-soft">
                  Elle n&apos;y est pas ? <SearchLink>Cherche-la par son nom</SearchLink>.
                </p>
              </>
            ) : (
              <p className="py-6 text-center text-[15px] text-ink-soft">
                Je ne reconnais pas la carte dans ce texte. Ajoute le code imprimé en bas de la carte, comme OP05-119, ou{" "}
                <SearchLink>cherche-la par son nom</SearchLink>.
              </p>
            )}
          </section>
        )}
      </main>
      {open && <CardSheet card={open} onClose={() => setOpen(null)} onChanged={() => check(text)} />}
    </>
  );
}

const SearchLink = ({ children }: { children: string }) => (
  <Link href="/recherche" className="font-bold text-sea hover:underline">{children}</Link>
);

function Out({ href, children }: { href: string; children: React.ReactNode }) {
  // Le lien vient d'un texte collé : http(s) uniquement.
  if (!/^https?:\/\//i.test(href)) return null;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 font-bold text-sea hover:underline">
      {children} <Icon name="out" className="h-4 w-4" />
    </a>
  );
}

function Warnings({ check }: { check: Check }) {
  const notes = [
    check.fake && "L'annonce parle de copie, de proxy ou de carte personnalisée : ce n'est pas une vraie carte.",
    check.lot && "On dirait un lot : le prix ne vaut pas pour une seule carte.",
    check.asian && "Version japonaise ou chinoise : je compare à la cote japonaise, souvent plus basse.",
  ].filter(Boolean);
  return notes.length > 0 && (
    <ul className="space-y-1 rounded-md border border-gold bg-sail px-3 py-2 text-[15px] text-ink">
      {notes.map((note) => <li key={String(note)}>{note}</li>)}
    </ul>
  );
}

const TONES: Record<Verdict["tone"], string> = {
  good: "border-good bg-good text-sail",
  fair: "border-sea bg-sea text-sail",
  bad: "border-bad bg-bad text-sail",
  careful: "border-gold bg-gold-light text-ink",
};

function Judgement({ card, asian, price, shipping, onPrice, onShipping }: {
  card: Card;
  asian: boolean;
  price: string;
  shipping: string;
  onPrice: (price: string) => void;
  onShipping: (shipping: string) => void;
}) {
  const value = asian ? card.price_asia_eur : card.price_eur;
  const asked = parseEur(price);
  const port = parseEur(shipping);
  const verdict = asked && port !== undefined && value ? judge(asked, port ?? 0, value) : null;
  return (
    <div className="space-y-3">
      <div className={`rounded-lg border-2 px-4 py-3 ${verdict ? TONES[verdict.tone] : "border-line-strong bg-card text-ink"}`}>
        {verdict ? (
          <>
            <p className="font-display text-2xl leading-tight">{verdict.title}</p>
            <p className="mt-1 text-[15px]">{verdict.text}</p>
            {verdict.offer !== null && <p className="mt-1 text-[15px] font-bold">Propose {eur(verdict.offer)} au vendeur.</p>}
          </>
        ) : (
          <p className="text-[15px]">
            {value === null
              ? "Pas de cote Cardmarket pour cette carte : compare avec les autres annonces."
              : asked === undefined || port === undefined
              ? "Je ne lis pas ce prix. Écris-le comme 12,50."
              : "Écris le prix demandé pour avoir le verdict."}
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Prix de l'article (€)">
          <input inputMode="decimal" value={price} onChange={(e) => onPrice(e.target.value)} placeholder="12,50" className={`tabular ${inputClass}`} />
        </Field>
        <Field label="Frais de port (€)">
          <input inputMode="decimal" value={shipping} onChange={(e) => onShipping(e.target.value)} placeholder="0" className={`tabular ${inputClass}`} />
        </Field>
      </div>
      <dl className="tabular space-y-1 text-[15px]">
        {verdict && (
          <Line label="Tu paierais en tout" hint="avec la protection acheteurs, 5 % et 0,70 €">{eur(verdict.total)}</Line>
        )}
        <Line label={asian ? "Cote japonaise" : "Cote"} hint="tendance Cardmarket">{eur(value)}</Line>
      </dl>
    </div>
  );
}

function Line({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-ink-soft">{label} <span className="text-[13px]">({hint})</span></dt>
      <dd className="shrink-0 text-lg font-extrabold text-ink">{children}</dd>
    </div>
  );
}
