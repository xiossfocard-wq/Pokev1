"use client";

import { useEffect, useState } from "react";
import PageHeader from "@/components/PageHeader";
import AccessSection from "@/components/settings/AccessSection";
import AlertsSection from "@/components/settings/AlertsSection";
import { toast } from "@/components/Toaster";
import { Button, ErrorNote, Field, inputClass, Section } from "@/components/ui";
import { fetchSettings, updateSettings, type AppSettings } from "@/lib/api";
import { errorText } from "@/lib/format";

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchSettings().then(setSettings).catch((err) => setError(errorText(err)));
  }, []);

  const number = (key: keyof AppSettings, min: number, max: number, step = 1) => (
    <input
      type="number"
      inputMode="decimal"
      value={settings && Number.isFinite(settings[key]) ? settings[key] : ""}
      min={min}
      max={max}
      step={step}
      required
      onChange={(e) => {
        const value = e.target.valueAsNumber;
        setSettings((s) => s && { ...s, [key]: value });
        setDirty(true);
      }}
      className={`tabular ${inputClass}`}
    />
  );

  async function save() {
    if (!settings) return;
    setSaving(true);
    setError(null);
    try {
      setSettings(await updateSettings(settings));
      setDirty(false);
      toast("Réglages enregistrés");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Réglages" back={{ href: "/collection", label: "Retour à la collection" }} />

      <main className="mx-auto max-w-2xl space-y-4 px-4 pb-16 pt-5">
        <AlertsSection />
        <AccessSection />

        {!settings && !error && <div className="skeleton h-72" />}
        {settings && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <Section title="Quand me prévenir">
              <Field label="Une de mes cartes bouge (%)" hint="Alerte quand une de tes cartes monte ou baisse d'autant, à partir de 5 € d'écart.">
                {number("value_alert_percent", 5, 500)}
              </Field>
              <Field label="Bonne affaire : note minimale (sur 100)" hint="Une annonce dont le prix de référence est incertain ne dépasse jamais 60.">
                {number("deal_score_threshold", 0, 100)}
              </Field>
            </Section>

            <Section title="Radar">
              <Field label="Masquer les annonces à ce prix ou moins (€)" hint="Les cartes à 1 € sont presque toujours des lots ou des titres trompeurs. 0 pour tout voir.">
                {number("min_listing_price", 0, 100, 0.5)}
              </Field>
              <Field label="Un passage toutes les (minutes)" hint="Le serveur gratuit s'endort entre deux visites : c'est au mieux cette fréquence.">
                {number("check_interval_minutes", 5, 180)}
              </Field>
              <div>
                <p className="mb-1 text-[13px] font-bold text-ink-soft">Ce qui compte dans la note</p>
                <div className="grid grid-cols-3 gap-3">
                  <Field label="Marge">{number("margin_weight", 0, 1, 0.05)}</Field>
                  <Field label="État">{number("quality_weight", 0, 1, 0.05)}</Field>
                  <Field label="Vendeur">{number("seller_weight", 0, 1, 0.05)}</Field>
                </div>
              </div>
            </Section>

            {error && <ErrorNote>{error}</ErrorNote>}
            <Button type="submit" tone="primary" className="w-full" disabled={saving || !dirty}>
              {saving ? "Enregistrement…" : "Enregistrer"}
            </Button>
          </form>
        )}
        {!settings && error && <ErrorNote>{error}</ErrorNote>}
      </main>
    </>
  );
}
