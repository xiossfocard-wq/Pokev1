"use client";

import { useEffect, useState } from "react";
import { toast } from "@/components/Toaster";
import { Button, ErrorNote, Section, Switch } from "@/components/ui";
import { fetchAlerts, removeDevice, testAlerts, type Alerts } from "@/lib/account";
import { errorText, when } from "@/lib/format";
import { disablePush, enablePush, isThisDevice, pushSupport, type PushSupport } from "@/lib/push";

const WHY: Record<Exclude<PushSupport, "ok">, string> = {
  blocked:
    "Tu as bloqué les notifications de ce site. Autorise-les dans le navigateur (icône à gauche de l'adresse, puis « Autorisations »), et reviens ici.",
  install: "Sur iPhone, ajoute d'abord l'app à l'écran d'accueil (« Partager », « Sur l'écran d'accueil »), puis ouvre-la depuis là.",
  none: "Ce navigateur ne sait pas recevoir d'alertes. Ouvre l'app dans Chrome.",
};
const CHANNELS = { telegram: "Telegram", email: "email" };

/** Alertes sur le téléphone : s'inscrire, essayer, retirer un appareil. */
export default function AlertsSection() {
  const [alerts, setAlerts] = useState<Alerts | null>(null);
  const [support, setSupport] = useState<PushSupport>("ok");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = () => fetchAlerts().then(setAlerts).catch((err) => setError(errorText(err)));
  useEffect(() => {
    setSupport(pushSupport());
    load();
  }, []);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof DOMException ? "Le navigateur a refusé l'inscription. Réessaie dans un moment." : errorText(err));
    } finally {
      await load();
      setSupport(pushSupport());
      setBusy(false);
    }
  }

  const here = alerts?.devices.some(isThisDevice) ?? false;
  const reached = [...(alerts?.devices.length ? ["push"] : []), ...(alerts?.channels ?? [])];

  return (
    <Section
      title="Alertes"
      intro="Tu es prévenu quand une carte que tu cherches passe sous ton prix, quand une bonne affaire apparaît et quand une de tes cartes prend de la valeur."
    >
      {error && <ErrorNote>{error}</ErrorNote>}
      <Switch
        label="Sur cet appareil"
        hint={support === "ok" ? "Même quand l'app est fermée" : WHY[support]}
        checked={here}
        disabled={!alerts || busy || (support !== "ok" && !here)}
        onChange={(on) =>
          run(async () => {
            if (!on) return disablePush();
            if (alerts && (await enablePush(alerts.public_key))) toast("Alertes activées sur cet appareil");
          })
        }
      />

      {alerts && alerts.devices.some((d) => !isThisDevice(d)) && (
        <div>
          <h3 className="text-[13px] font-bold text-ink-soft">Tes autres appareils</h3>
          <ul className="divide-y divide-line">
            {alerts.devices.filter((d) => !isThisDevice(d)).map((device) => (
              <li key={device.id} className="flex items-center gap-3 py-1 text-[15px]">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-ink">{device.label}</span>
                  <span className="block text-[13px] text-ink-soft">
                    {device.last_sent_at ? `Dernière alerte ${when(device.last_sent_at)}` : `Inscrit ${when(device.created_at)}`}
                  </span>
                </span>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => removeDevice(device.id))}
                  className="min-h-11 px-2 text-[13px] text-ink-soft hover:text-bad"
                >
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {alerts && alerts.channels.length > 0 && (
        <p className="text-[15px] text-ink-soft">Aussi par {alerts.channels.map((c) => CHANNELS[c]).join(" et ")}, réglé sur le serveur.</p>
      )}
      {reached.length > 0 && (
        <div className="space-y-1.5">
          <Button
            className="w-full"
            disabled={busy}
            onClick={() =>
              run(async () => {
                const { sent } = await testAlerts();
                if (sent.length === 0) setError("Aucune alerte n'est partie. Désactive puis réactive les alertes sur cet appareil.");
                else toast("Alerte d'essai envoyée");
              })
            }
          >
            Envoyer une alerte d&apos;essai
          </Button>
          {here && /Android/.test(navigator.userAgent) && (
            <p className="text-[13px] leading-snug text-ink-soft">
              Rien reçu ? Sur Xiaomi, autorise Chrome à démarrer automatiquement et enlève sa restriction de batterie
              (Paramètres du téléphone, Applications, Chrome).
            </p>
          )}
        </div>
      )}
    </Section>
  );
}
