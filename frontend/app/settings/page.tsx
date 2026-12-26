"use client";

import { useEffect, useState } from "react";
import PageHeader from "@/components/PageHeader";
import { Button, ErrorNote, inputClass } from "@/components/ui";
import { fetchSettings, updateSettings, type AppSettings } from "@/lib/api";

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    fetchSettings()
      .then(setSettings)
      .catch((err) => setLoadError(err instanceof Error ? err.message : String(err)));
  }, []);

  function set<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
    setSettings((s) => (s ? { ...s, [key]: value } : s));
    setSaved(false);
    setSaveError(null);
  }

  async function save() {
    if (!settings) return;
    setSaving(true);
    setSaveError(null);
    try {
      setSettings(await updateSettings(settings));
      setSaved(true);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Réglages" back={{ href: "/", label: "Retour au radar" }} />

      <main className="mx-auto max-w-2xl px-4 pb-16 pt-6">
        {loadError && (
          <ErrorNote>Impossible de charger les réglages. [{loadError}]</ErrorNote>
        )}

        {!settings && !loadError && (
          <div className="flex flex-col gap-3">
            <div className="skeleton h-24" />
            <div className="skeleton h-24" />
            <div className="skeleton h-40" />
          </div>
        )}

        {settings && (
          <div className="flex flex-col gap-4">
            <Section title="Ce que tu vois">
              <Field
                label="Prix minimum affiché (€)"
                hint="Les annonces à ce prix ou en dessous sont masquées. Les cartes à 1 € sont presque toujours des lots ou des titres trompeurs. Mettre 0 pour tout revoir."
                value={settings.min_listing_price}
                onChange={(v) => set("min_listing_price", v)}
                min={0}
                max={100}
                step={0.5}
              />
            </Section>

            <Section title="Alertes">
              <Field
                label="Ma carte prend de la valeur (%)"
                hint="Une alerte part quand une de tes cartes monte ou baisse d'autant, à partir de 5 € d'écart."
                value={settings.value_alert_percent}
                onChange={(v) => set("value_alert_percent", v)}
                min={5}
                max={500}
              />
              <Field
                label="Bonne affaire : score minimum (sur 100)"
                hint="Une notification Telegram ou email part quand une annonce dépasse ce score. Les annonces au prix incertain ne dépassent jamais 60."
                value={settings.deal_score_threshold}
                onChange={(v) => set("deal_score_threshold", v)}
                min={0}
                max={100}
              />
              <Field
                label="Intervalle de vérification (minutes)"
                hint="Fréquence des cycles de collecte. Sur l'hébergement gratuit, le serveur s'endort entre deux visites : la fréquence réelle dépend surtout de l'automate de réveil."
                value={settings.check_interval_minutes}
                onChange={(v) => set("check_interval_minutes", v)}
                min={5}
                max={180}
              />
            </Section>

            <Section
              title="Pondération du score"
              intro="Les trois valeurs sont ramenées à un total de 100 % ; pas besoin qu'elles somment exactement."
            >
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Marge" value={settings.margin_weight} onChange={(v) => set("margin_weight", v)} min={0} max={1} step={0.05} />
                <Field label="Qualité" value={settings.quality_weight} onChange={(v) => set("quality_weight", v)} min={0} max={1} step={0.05} />
                <Field label="Vendeur" value={settings.seller_weight} onChange={(v) => set("seller_weight", v)} min={0} max={1} step={0.05} />
              </div>
            </Section>

            {saveError && (
              <ErrorNote>Enregistrement impossible. [{saveError}]</ErrorNote>
            )}

            <Button tone="primary" onClick={save} disabled={saving}>
              {saving ? "Enregistrement…" : saved ? "Enregistré ✓" : "Enregistrer"}
            </Button>
          </div>
        )}
      </main>
    </>
  );
}

function Section({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border border-line-strong bg-card p-4">
      <h2 className="font-display text-lg text-ink">{title}</h2>
      {intro && <p className="mt-0.5 text-sm text-ink-soft">{intro}</p>}
      <div className="mt-3 flex flex-col gap-4">{children}</div>
    </section>
  );
}

function Field({
  label,
  hint,
  value,
  onChange,
  min,
  max,
  step = 1,
}: {
  label: string;
  hint?: string;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
}) {
  return (
    <label className="block">
      <span className="mb-1 block font-bold text-ink">{label}</span>
      {hint && <span className="mb-1.5 block text-sm leading-relaxed text-ink-soft">{hint}</span>}
      <input
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(Number(e.target.value))}
        className={`tabular ${inputClass}`}
      />
    </label>
  );
}
