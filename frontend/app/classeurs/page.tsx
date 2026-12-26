"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BinderForm from "@/components/BinderForm";
import Icon from "@/components/Icon";
import PageHeader from "@/components/PageHeader";
import { toast } from "@/components/Toaster";
import { Button, EmptyState, ErrorNote, Waking } from "@/components/ui";
import { choicesFrom, exists, newBinderFor, type Choice } from "@/lib/binderChoices";
import { binderHex } from "@/lib/binderColors";
import { createBinder, fetchBinders, fetchSuggestions, imageUrl, type Binder } from "@/lib/collection";
import { errorText, eur, plural } from "@/lib/format";
import { useCached } from "@/lib/useCached";

export default function BindersPage() {
  const { data, error, refresh } = useCached("binders", fetchBinders);
  const { data: suggestions } = useCached("binder-suggestions", fetchSuggestions);
  const [adding, setAdding] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const router = useRouter();

  const ready = useMemo(() => {
    if (!data || !suggestions) return [];
    const left = choicesFrom(suggestions).filter((c) => !exists(data.binders, c));
    // Un classeur d'une ou deux cartes n'a pas d'intérêt.
    const people = left.filter((c) => c.rule === "character" && c.count >= 4).slice(0, 6);
    return [...left.filter((c) => c.rule !== "character"), ...people];
  }, [data, suggestions]);

  async function add(choice: Choice) {
    setAdding(choice.key);
    try {
      await createBinder(newBinderFor(choice));
      await refresh();
      toast(`Classeur « ${choice.label} » rempli`);
    } catch (err) {
      toast(errorText(err));
    } finally {
      setAdding(null);
    }
  }

  return (
    <>
      <PageHeader
        title="Classeurs"
        actions={
          <Button tone="primary" onClick={() => setCreating(true)}>
            <Icon name="plus" className="h-4 w-4" /> Nouveau
          </Button>
        }
      />
      <main className="mx-auto max-w-6xl space-y-5 px-4 py-5">
        {error && <ErrorNote>{error}</ErrorNote>}
        {!data && !error && <Waking />}

        {data && data.unfiled_count > 0 && data.binders.length > 0 && (
          <p className="rounded-md bg-card px-3 py-2.5 text-sm text-ink-soft">
            <span className="font-semibold text-sea">
              {plural(data.unfiled_count, "carte à ranger", "cartes à ranger")}.
            </span>{" "}
            Crée un classeur automatique, ou ouvre un classeur libre pour les glisser dans ses pochettes.
          </p>
        )}

        {data && data.binders.length === 0 && (
          <EmptyState
            title="Aucun classeur sur l'étagère"
            actions={<Button tone="primary" onClick={() => setCreating(true)}>Créer mon premier classeur</Button>}
          >
            Belles cartes, un personnage, une couleur : choisis, l&apos;app remplit les pages et te dit où se trouve
            chaque carte.
          </EmptyState>
        )}

        {data && data.binders.length > 0 && (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
            {data.binders.map((binder) => <Cover key={binder.id} binder={binder} />)}
          </ul>
        )}

        {ready.length > 0 && (
          <section className="space-y-2.5">
            <h2 className="font-display text-lg text-ink">Prêts à remplir</h2>
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {ready.map((choice) => (
                <li key={choice.key}>
                  <button
                    type="button"
                    disabled={adding !== null}
                    onClick={() => add(choice)}
                    className="flex min-h-14 w-full items-center gap-3 rounded-md border border-line-strong bg-card px-3 text-left transition-colors hover:border-sea disabled:opacity-60"
                  >
                    <span className="h-9 w-7 shrink-0 rounded-l-sm rounded-r-md" style={{ background: binderHex(newBinderFor(choice).color) }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold text-ink">{choice.label}</span>
                      <span className="tabular block text-[13px] text-ink-soft">{plural(choice.count, "carte")}</span>
                    </span>
                    <Icon name="plus" className="h-5 w-5 text-sea" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {creating && (
        <BinderForm
          onClose={() => setCreating(false)}
          onSubmit={async (values) => {
            const binder = await createBinder(values);
            router.push(`/classeurs/${binder.id}`);
          }}
        />
      )}
    </>
  );
}

/** Couverture du classeur, ses plus belles cartes en vitrine. */
function Cover({ binder }: { binder: Binder }) {
  return (
    <li>
      <Link href={`/classeurs/${binder.id}`} className="group block">
        <span
          className="leather relative block aspect-[4/5] overflow-hidden rounded-l-[4px] rounded-r-xl transition-transform duration-200 group-hover:-translate-y-1"
          style={{ backgroundColor: binderHex(binder.color) }}
        >
          <span className="absolute inset-0 left-[14%] flex items-center justify-center">
            {binder.covers.filter((c): c is string => c !== null).reverse().map((image, index, all) => {
              const offset = index - (all.length - 1) / 2;
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={image}
                  src={imageUrl(image)}
                  alt=""
                  loading="lazy"
                  className="absolute w-[46%] rounded-[4px] shadow-[0_6px_14px_rgba(0,0,0,.45)]"
                  style={{ transform: `translateX(${offset * 30}%) rotate(${offset * 9}deg)` }}
                />
              );
            })}
          </span>
        </span>
        <span className="mt-2 block truncate font-bold text-ink">{binder.name}</span>
        <span className="tabular block text-[13px] text-ink-soft">
          {binder.kind === "set"
            ? `${binder.filled_count} / ${binder.total_count}`
            : plural(binder.filled_count, "carte")}
          {binder.value_eur > 0 && `, ${eur(binder.value_eur)}`}
        </span>
      </Link>
    </li>
  );
}
