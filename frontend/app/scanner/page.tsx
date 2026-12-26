"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import CardDetailPanel from "@/components/CardDetailPanel";
import VisuelCarte from "@/components/VisuelCarte";
import {
  fetchEtatScanner,
  scannerPhoto,
  scannerTexte,
  type CandidatScan,
  type ResultatScan,
} from "@/lib/api";
import { formatEur } from "@/lib/format";

/**
 * Le scanner : on vise une carte avec la caméra, l'application lit son code
 * (« OP14-027 », imprimé en bas à droite) et affiche toutes ses versions
 * avec leur prix.
 *
 * La lecture se fait d'abord dans le navigateur (OCR, gratuit) ; si le code
 * reste illisible et qu'une clé IA est configurée sur le serveur, la photo
 * est lue par Claude. En dernier recours : taper le code.
 *
 * La caméra n'est accessible que sur une page sûre (https, ou localhost sur
 * l'ordinateur). Sur un téléphone en http, le bouton « Prendre une photo »
 * ouvre l'appareil photo du téléphone à la place.
 */

// Proportions d'une carte, et la zone du code dans la carte (bas, à droite).
const RATIO_CARTE = 63 / 88;
// Les zones lues débordent un peu du cadre : la carte est rarement alignée
// au pixel près, et le code est collé au bord.
// D'abord la zone exacte du code (une ligne) ; puis des zones plus larges,
// lues comme du texte épars, si la carte est mal alignée.
const ZONES_AFFICHEES = { x: 0.4, y: 0.86, l: 0.6, h: 0.14 };
const ZONES = [
  { ...ZONES_AFFICHEES, mode: "6" },
  { x: 0.3, y: 0.8, l: 0.8, h: 0.26, mode: "11" },
  { x: -0.08, y: 0.6, l: 1.16, h: 0.48, mode: "11" },
];

type Worker = {
  recognize: (image: HTMLCanvasElement) => Promise<{ data: { text: string } }>;
  setParameters: (p: Record<string, string>) => Promise<unknown>;
};
let ocr: Promise<Worker> | null = null;

function lecteurOCR(): Promise<Worker> {
  // Chargé à la première lecture seulement : plusieurs Mo, inutiles tant
  // qu'on ne scanne pas.
  ocr ??= import("tesseract.js").then(async ({ createWorker }) => {
    // Fichiers servis par le site lui-même (public/ocr) : aucun CDN requis.
    const worker = await createWorker("eng", 1, {
      workerPath: "/ocr/worker.min.js",
      corePath: "/ocr/core",
      langPath: "/ocr/lang",
    });
    await worker.setParameters({ tessedit_char_whitelist: "OPSTEBR0123456789-" });
    return worker as unknown as Worker;
  });
  return ocr;
}

/** Une zone d'une image, agrandie et en niveaux de gris : l'OCR lit mieux. */
function extraire(
  source: HTMLCanvasElement | HTMLImageElement,
  sx: number,
  sy: number,
  sl: number,
  sh: number,
  agrandir = 3
): HTMLCanvasElement {
  // Jamais hors de l'image : une zone qui déborde du cadre peut déborder de la photo.
  const largeur = source.width;
  const hauteur = source.height;
  const x0 = Math.max(0, sx);
  const y0 = Math.max(0, sy);
  sl = Math.min(largeur, sx + sl) - x0;
  sh = Math.min(hauteur, sy + sh) - y0;
  sx = x0;
  sy = y0;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(sl * agrandir));
  c.height = Math.max(1, Math.round(sh * agrandir));
  const g = c.getContext("2d")!;
  g.filter = "grayscale(1) contrast(1.6)";
  g.drawImage(source, sx, sy, sl, sh, 0, 0, c.width, c.height);
  return c;
}

/** Le rectangle de la carte (en pixels de la vidéo), d'après le cadre affiché. */
function rectangleCarte(video: HTMLVideoElement, cadre: HTMLElement) {
  const conteneur = video.getBoundingClientRect();
  const zone = cadre.getBoundingClientRect();
  const vl = video.videoWidth;
  const vh = video.videoHeight;
  // La vidéo est affichée en « object-cover » : agrandie puis rognée.
  const echelle = Math.max(conteneur.width / vl, conteneur.height / vh);
  const decalageX = (conteneur.width - vl * echelle) / 2;
  const decalageY = (conteneur.height - vh * echelle) / 2;
  return {
    x: (zone.left - conteneur.left - decalageX) / echelle,
    y: (zone.top - conteneur.top - decalageY) / echelle,
    l: zone.width / echelle,
    h: zone.height / echelle,
  };
}

function enJpeg(source: HTMLCanvasElement | HTMLImageElement, x: number, y: number, l: number, h: number, max = 1280): string {
  const echelle = Math.min(1, max / Math.max(l, h));
  const c = document.createElement("canvas");
  c.width = Math.round(l * echelle);
  c.height = Math.round(h * echelle);
  c.getContext("2d")!.drawImage(source, x, y, l, h, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}

export default function ScannerPage() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const cadreRef = useRef<HTMLDivElement>(null);
  const fluxRef = useRef<MediaStream | null>(null);
  const [camera, setCamera] = useState<"eteinte" | "allumee" | "impossible">("eteinte");
  const [lectureIA, setLectureIA] = useState(false);
  const [etape, setEtape] = useState<string | null>(null);
  const [resultat, setResultat] = useState<ResultatScan | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saisie, setSaisie] = useState("");
  const [historique, setHistorique] = useState<CandidatScan[]>([]);
  const [carteOuverte, setCarteOuverte] = useState<number | null>(null);

  // Choisir une version remplace, dans l'historique, celle retenue d'office
  // pour ce code : le total compte la carte qu'on tient vraiment.
  function choisir(c: CandidatScan) {
    setHistorique((h) => [c, ...h.filter((x) => x.card_code !== c.card_code)].slice(0, 12));
    setCarteOuverte(c.id);
  }

  useEffect(() => {
    fetchEtatScanner()
      .then((e) => setLectureIA(e.lecture_ia))
      .catch(() => {});
    return () => fluxRef.current?.getTracks().forEach((t) => t.stop());
  }, []);

  async function allumer() {
    setMessage(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera("impossible");
      return;
    }
    try {
      const flux = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      fluxRef.current = flux;
      if (videoRef.current) {
        videoRef.current.srcObject = flux;
        await videoRef.current.play();
      }
      setCamera("allumee");
    } catch {
      setCamera("impossible");
    }
  }

  function eteindre() {
    fluxRef.current?.getTracks().forEach((t) => t.stop());
    fluxRef.current = null;
    setCamera("eteinte");
  }

  const afficher = useCallback((r: ResultatScan) => {
    setResultat(r);
    if (r.candidats.length) {
      setMessage(null);
      const meilleur = r.candidats.find((c) => c.probable) ?? r.candidats[0];
      setHistorique((h) => [meilleur, ...h.filter((c) => c.card_code !== meilleur.card_code)].slice(0, 12));
    } else {
      setMessage(
        r.codes_lus.length
          ? `Code lu (${r.codes_lus.join(", ")}) mais absent du catalogue.`
          : "Code illisible : rapproche la carte, évite les reflets, ou tape le code."
      );
    }
  }, []);

  /** OCR d'abord, puis l'IA si besoin et si possible. */
  async function lire(source: HTMLCanvasElement | HTMLImageElement, carte: { x: number; y: number; l: number; h: number }) {
    setResultat(null);
    setMessage(null);
    try {
      setEtape("Lecture du code…");
      const lecteur = await lecteurOCR();
      for (const zone of ZONES) {
        await lecteur.setParameters({ tessedit_pageseg_mode: zone.mode });
        const image = extraire(
          source,
          carte.x + zone.x * carte.l,
          carte.y + zone.y * carte.h,
          zone.l * carte.l,
          zone.h * carte.h
        );
        const { data } = await lecteur.recognize(image);
        const r = await scannerTexte(data.text);
        if (r.candidats.length) {
          afficher(r);
          return;
        }
      }
      if (lectureIA) {
        setEtape("Lecture de la photo par l'IA…");
        afficher(await scannerPhoto(enJpeg(source, carte.x, carte.y, carte.l, carte.h)));
        return;
      }
      afficher({ code: null, codes_lus: [], candidats: [] });
    } catch (e) {
      setMessage(e instanceof Error ? e.message : String(e));
    } finally {
      setEtape(null);
    }
  }

  async function scanner() {
    const video = videoRef.current;
    const cadre = cadreRef.current;
    if (!video || !cadre || !video.videoWidth) return;
    // Une image figée : la carte peut bouger pendant la lecture.
    const fige = document.createElement("canvas");
    fige.width = video.videoWidth;
    fige.height = video.videoHeight;
    fige.getContext("2d")!.drawImage(video, 0, 0);
    await lire(fige, rectangleCarte(video, cadre));
  }

  async function photo(fichier: File) {
    const image = new Image();
    image.src = URL.createObjectURL(fichier);
    await image.decode();
    // Sur une photo, on ne sait pas où est la carte : on suppose qu'elle
    // remplit l'image, cadrée au centre aux proportions d'une carte.
    const l = Math.min(image.width, image.height * RATIO_CARTE);
    const h = l / RATIO_CARTE;
    await lire(image, { x: (image.width - l) / 2, y: (image.height - h) / 2, l, h });
    URL.revokeObjectURL(image.src);
  }

  async function chercherCode(e: React.FormEvent) {
    e.preventDefault();
    if (!saisie.trim()) return;
    setEtape("Recherche…");
    try {
      afficher(await scannerTexte(saisie));
    } catch (erreur) {
      setMessage(erreur instanceof Error ? erreur.message : String(erreur));
    } finally {
      setEtape(null);
    }
  }

  return (
    <>
      <header className="sticky top-0 z-20 border-b border-ink-800 bg-ink-950/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <Link href="/" className="font-display text-lg leading-none text-parchment-100">
            Radar
          </Link>
          <span className="text-ink-400">/</span>
          <span className="text-sm text-parchment-100">Scanner</span>
          <div className="ml-auto flex gap-1.5">
            <Link
              href="/sets"
              className="rounded-md border border-ink-700 px-2.5 py-1.5 text-xs text-parchment-100 transition-colors hover:border-ember-500"
            >
              Sets
            </Link>
            <Link
              href="/collection"
              className="rounded-md border border-ink-700 px-2.5 py-1.5 text-xs text-parchment-100 transition-colors hover:border-ember-500"
            >
              Collection
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-4 pb-16 pt-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <section>
          <h1 className="font-display text-2xl text-parchment-100">Scanner une carte</h1>
          <p className="mt-1 text-xs leading-relaxed text-ink-400">
            Place la carte dans le cadre, le code (ex. OP14-027) bien lisible en bas à droite, puis « Scanner ».
            {lectureIA ? " Si le code reste illisible, la photo est lue par l'IA." : ""}
          </p>

          <div className="relative mt-3 aspect-[3/4] w-full overflow-hidden rounded-lg border border-ink-700 bg-ink-950 sm:aspect-[4/3]">
            <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
            {camera === "allumee" && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div
                  ref={cadreRef}
                  className="relative h-[86%] rounded-lg border-2 border-ember-400/90 shadow-[0_0_0_9999px_rgba(11,13,18,0.55)]"
                  style={{ aspectRatio: `${RATIO_CARTE}` }}
                >
                  <div
                    className="absolute rounded border border-dashed border-amber-200/90"
                    style={{
                      left: `${ZONES_AFFICHEES.x * 100}%`,
                      top: `${ZONES_AFFICHEES.y * 100}%`,
                      width: `${ZONES_AFFICHEES.l * 100}%`,
                      height: `${ZONES_AFFICHEES.h * 100}%`,
                    }}
                  />
                  <span className="absolute -bottom-6 right-0 text-[10px] text-amber-200">code ici</span>
                </div>
              </div>
            )}
            {camera !== "allumee" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
                {camera === "impossible" ? (
                  <p className="text-xs text-ink-400">
                    Caméra indisponible ici (autorisation refusée, ou page non sécurisée : la caméra exige https, ou
                    localhost sur l&apos;ordinateur). Utilise « Prendre une photo ».
                  </p>
                ) : (
                  <button
                    type="button"
                    onClick={allumer}
                    className="rounded-md border border-ember-500/50 bg-ember-500/10 px-4 py-2 text-sm font-medium text-ember-400 hover:bg-ember-500/20"
                  >
                    📷 Allumer la caméra
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            {camera === "allumee" && (
              <>
                <button
                  type="button"
                  onClick={scanner}
                  disabled={!!etape}
                  className="rounded-md border border-ember-500/60 bg-ember-500/20 px-5 py-2 text-sm font-semibold text-ember-400 hover:bg-ember-500/30 disabled:opacity-50"
                >
                  {etape ?? "Scanner"}
                </button>
                <button
                  type="button"
                  onClick={eteindre}
                  className="rounded-md border border-ink-700 px-3 py-2 text-xs text-ink-400 hover:text-parchment-100"
                >
                  Éteindre
                </button>
              </>
            )}
            <label className="cursor-pointer rounded-md border border-ink-700 px-3 py-2 text-xs text-parchment-100 hover:border-ember-500">
              Prendre une photo
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) photo(f);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          <form onSubmit={chercherCode} className="mt-3 flex gap-2">
            <input
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
              placeholder="Ou tape le code : OP14-027"
              aria-label="Code de la carte"
              className="w-full max-w-[17rem] rounded-md border border-ink-700 bg-ink-800/80 px-3 py-1.5 font-mono text-sm uppercase text-parchment-100 placeholder:normal-case placeholder:text-ink-400 focus:border-ember-500 focus:outline-none"
            />
            <button type="submit" className="rounded-md border border-ink-700 px-3 py-1.5 text-xs text-parchment-100 hover:border-ember-500">
              Chercher
            </button>
          </form>
          {etape && camera !== "allumee" && <p className="mt-2 text-xs text-ink-400">{etape}</p>}
        </section>

        <section>
          {message && (
            <div className="rounded-md border border-ink-700 bg-ink-800/60 px-3 py-2 text-xs text-parchment-100/85">
              {message}
            </div>
          )}

          {resultat && resultat.candidats.length > 0 && (
            <div>
              <p className="font-mono text-xs text-amber-200">{resultat.code}</p>
              <h2 className="font-display text-xl text-parchment-100">
                {resultat.candidats[0].display_name.replace(/\s*\(.*\)$/, "")}
              </h2>
              {resultat.lu && (
                <p className="mt-0.5 text-[11px] text-ink-400">
                  Lu par l&apos;IA : {[resultat.lu.version, resultat.lu.langue].filter(Boolean).join(", ") || "—"}
                  {resultat.lu.confiance ? ` (confiance ${resultat.lu.confiance})` : ""}
                </p>
              )}
              <p className="mt-1 text-[11px] text-ink-400">
                Toutes ses versions : choisis celle que tu tiens. Un clic ouvre la fiche (Cardmarket, CardNexus,
                collection).
              </p>
              <ul className="mt-3 flex list-none flex-col gap-2 p-0">
                {resultat.candidats.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => choisir(c)}
                      className={`flex w-full items-center gap-3 rounded-md border p-2 text-left transition-colors hover:border-ember-500/60 ${
                        c.probable ? "border-amber-300/70 bg-amber-300/5" : "border-ink-700 bg-ink-900"
                      }`}
                    >
                      <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-sm bg-ink-950">
                        <VisuelCarte src={c.image_url} alt={c.display_name} sizes="56px" repli={() => null} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm capitalize text-parchment-100">
                          {c.version}
                          {c.probable && <span className="ml-2 text-[10px] normal-case text-amber-200">probablement celle-ci</span>}
                        </p>
                        <p className="text-[11px] text-ink-400">
                          {c.language === "fr" ? "Français" : c.language === "en" ? "Anglais" : "Langue inconnue"}
                          {c.rarity ? ` · ${c.rarity}` : ""}
                        </p>
                        {c.series_name && <p className="truncate text-[11px] text-ink-400">{c.series_name}</p>}
                      </div>
                      <span className="tabular shrink-0 font-mono text-lg text-parchment-100">
                        {c.price_eur ? formatEur(c.price_eur) : "—"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {!resultat && !message && (
            <p className="text-xs text-ink-400">Le résultat du scan s&apos;affichera ici.</p>
          )}

          {historique.length > 0 && (
            <div className="mt-6">
              <p className="mb-1.5 font-mono text-[10px] uppercase tracking-[0.12em] text-ink-400">
                Derniers scans · la version choisie compte
              </p>
              <ul className="flex list-none flex-col gap-1 p-0">
                {historique.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      onClick={() => setCarteOuverte(c.id)}
                      className="flex w-full items-baseline justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:bg-ink-800"
                    >
                      <span className="truncate text-parchment-100">
                        <span className="font-mono text-ink-400">{c.card_code}</span> {c.display_name}
                      </span>
                      <span className="tabular shrink-0 font-mono text-parchment-100">
                        {c.price_eur ? formatEur(c.price_eur) : "—"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <p className="mt-1 text-[11px] text-ink-400">
                Total :{" "}
                <span className="tabular font-mono text-parchment-100">
                  {formatEur(historique.reduce((t, c) => t + (c.price_eur ?? 0), 0))}
                </span>
              </p>
            </div>
          )}
        </section>
      </main>

      {carteOuverte !== null && <CardDetailPanel cardId={carteOuverte} onClose={() => setCarteOuverte(null)} />}
    </>
  );
}
