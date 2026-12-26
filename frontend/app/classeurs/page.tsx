"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import BinderForm from "@/components/BinderForm";
import Icon from "@/components/Icon";
import PageHeader from "@/components/PageHeader";
import { Button, EmptyState, ErrorNote, Waking } from "@/components/ui";
import { binderHex } from "@/lib/binderColors";
import { createBinder, fetchBinders, type Binder } from "@/lib/collection";
import { eur, plural } from "@/lib/format";
import { useCached } from "@/lib/useCached";

export default function BindersPage() {
  const { data, error } = useCached("binders", fetchBinders);
  const [creating, setCreating] = useState(false);
  const router = useRouter();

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
          <p className="rounded-md bg-ink-800 px-3 py-2.5 text-sm text-ink-400">
            <span className="font-semibold text-ember-400">
              {plural(data.unfiled_count, "carte à ranger", "cartes à ranger")}.
            </span>{" "}
            Ouvre un classeur libre pour les glisser dans ses pochettes.
          </p>
        )}

        {data && data.binders.length === 0 && (
          <EmptyState
            title="Aucun classeur sur l'étagère"
            actions={<Button tone="primary" onClick={() => setCreating(true)}>Créer mon premier classeur</Button>}
          >
            Crée un classeur libre pour y glisser tes cartes, ou un classeur d&apos;extension qui se remplit tout seul
            et te montre ce qui manque.
          </EmptyState>
        )}

        {data && data.binders.length > 0 && (
          <ul className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
            {data.binders.map((binder) => <Cover key={binder.id} binder={binder} />)}
          </ul>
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
          className="relative block aspect-[4/5] overflow-hidden rounded-l-[5px] rounded-r-xl shadow-lg transition-transform duration-200 group-hover:-translate-y-1"
          style={{
            background: `linear-gradient(90deg, rgba(0,0,0,.42) 0, rgba(0,0,0,.12) 9%, rgba(255,255,255,.1) 11%, transparent 15%), ${binderHex(binder.color)}`,
          }}
        >
          <span className="absolute inset-0 left-[14%] flex items-center justify-center">
            {binder.covers.slice(0, 3).reverse().map((image, index, all) => {
              const offset = index - (all.length - 1) / 2;
              return (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={image}
                  src={`${image}/low.webp`}
                  alt=""
                  loading="lazy"
                  className="absolute w-[46%] rounded-[4px] shadow-[0_6px_14px_rgba(0,0,0,.45)]"
                  style={{ transform: `translateX(${offset * 30}%) rotate(${offset * 9}deg)` }}
                />
              );
            })}
          </span>
        </span>
        <span className="mt-2 block truncate font-medium text-parchment-100">{binder.name}</span>
        <span className="tabular block text-xs text-ink-400">
          {binder.kind === "set"
            ? `${binder.filled_count} / ${binder.total_count}`
            : plural(binder.filled_count, "carte")}
          {binder.value_eur > 0 && `, ${eur(binder.value_eur)}`}
        </span>
      </Link>
    </li>
  );
}
