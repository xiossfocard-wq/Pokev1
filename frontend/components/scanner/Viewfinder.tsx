"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import Icon, { type IconName } from "@/components/Icon";
import { Button } from "@/components/ui";
import type { CardReader, Layout, Lecture } from "@/lib/scanner";
import { useCamera } from "@/lib/useCamera";
import { guides, type Pixels } from "@/lib/vision";

/** Largeur d'une carte dans l'image analysée : au-delà, on ne lit pas mieux. */
const CARD_WIDTH = 135;

export type Mark = "found" | "doubt";

const NONE: [number, string][] = [];

/** Partie visible de la source, en pixels de la source. */
interface Area { x: number; y: number; width: number; height: number }

function grab(source: CanvasImageSource, area: Area, layout: Layout, canvas: HTMLCanvasElement): Pixels | null {
  const [guide] = guides(layout.cols, layout.rows, area.width, area.height, layout.fill);
  const scale = CARD_WIDTH / (guide[2] - guide[0]);
  canvas.width = Math.round(area.width * scale);
  canvas.height = Math.round(area.height * scale);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, canvas.width, canvas.height);
  const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
  return { data, width, height };
}

/** Ce que montre un cadre de proportions `ratio` rempli par la source, agrandie `zoom` fois. */
function visible(width: number, height: number, ratio: number, zoom: number, dx = 0, dy = 0): Area {
  const w = Math.min(width, height * ratio) / zoom, h = w / ratio;
  return { x: (width - w) / 2 - dx * w, y: (height - h) / 2 - dy * h, width: w, height: h };
}

interface Place { zoom: number; dx: number; dy: number }

/** Le cadrage `at`, corrigé pour amener dans le cadre la carte trouvée en `quad`. */
function centred(at: Place, quad: number[], image: { width: number; height: number }, layout: Layout): Place {
  const [guide] = guides(layout.cols, layout.rows, image.width, image.height, layout.fill);
  const change = (guide[2] - guide[0]) / Math.hypot(quad[2] - quad[0], quad[3] - quad[1]);
  const x = (quad[0] + quad[2] + quad[4] + quad[6]) / 4 / image.width - 0.5;
  const y = (quad[1] + quad[3] + quad[5] + quad[7]) / 4 / image.height - 0.5;
  return { zoom: at.zoom * change, dx: change * (at.dx - x), dy: change * (at.dy - y) };
}

/**
 * Le viseur : caméra, ou photo déplaçable au doigt, sous le même cadre.
 * Lit en continu et rend chaque lecture à `onReading`.
 */
export default function Viewfinder({ reader, layout, zoom = 1, todo, known = NONE, paused = false, mark, onReading, children }: {
  reader: CardReader;
  layout: Layout;
  /** Agrandissement de la caméra : permet de rester à une distance où elle fait le point. */
  zoom?: number;
  /** Emplacements encore à lire. */
  todo: number[];
  /** Cartes déjà lues sur cette page : elles aident à trouver les autres. */
  known?: [number, string][];
  paused?: boolean;
  mark?: (pocket: number) => Mark | undefined;
  /** `still` : lue sur une photo, il n'y aura pas de seconde lecture. */
  onReading: (pocket: number, lecture: Lecture | null, still: boolean) => void;
  children?: ReactNode;
}) {
  const [photo, setPhoto] = useState<{ url: string; image: HTMLImageElement } | null>(null);
  const [place, setPlace] = useState<Place>({ zoom: 1, dx: 0, dy: 0 });
  const [search, setSearch] = useState<"on" | "found" | "lost">("on");
  const camera = useCamera(!photo && !paused);
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const input = useRef<HTMLInputElement>(null);

  // Cadre aux proportions de ce qu'on vise : une carte, ou la page entière.
  const { ratio, frames } = useMemo(() => {
    const all = guides(layout.cols, layout.rows, 1000, 1000, 1);
    const last = all[all.length - 1];
    const ratio = all.length === 1 ? 0.84 : (last[4] - all[0][0]) / (last[5] - all[0][1]);
    const width = 1000 * ratio;
    return {
      ratio,
      frames: guides(layout.cols, layout.rows, width, 1000, layout.fill).map(([x, y, right, , , bottom]) => ({
        left: `${(100 * x) / width}%`, top: `${y / 10}%`,
        width: `${(100 * (right - x)) / width}%`, height: `${(bottom - y) / 10}%`,
      })),
    };
  }, [layout]);

  const live = useRef({ todo, known, onReading, place });
  live.current = { todo, known, onReading, place };
  const { state, read } = reader;

  useEffect(() => {
    if (state !== "ready" || paused || (!photo && camera.state !== "on")) return;
    let running = true;
    const surface = (canvas.current ??= document.createElement("canvas"));

    /** Lit ce que montre le cadre maintenant. */
    async function look(attempt: number | null) {
      const { todo: wanted, known: landmarks, place: at } = live.current;
      const source = photo?.image ?? camera.video.current;
      const width = photo ? photo.image.naturalWidth : camera.video.current?.videoWidth ?? 0;
      const height = photo ? photo.image.naturalHeight : camera.video.current?.videoHeight ?? 0;
      if (!source || !width || !height || !wanted.length) return null;
      const area = photo ? visible(width, height, ratio, at.zoom, at.dx, at.dy) : visible(width, height, ratio, zoom);
      const image = grab(source, area, layout, surface);
      if (!image) return null;
      const size = { width: image.width, height: image.height };
      return read({ image, layout, todo: wanted, known: landmarks, attempt }, (pocket, lecture) => {
        if (!running) return;
        // Carte trouvée ailleurs que dans le cadre : la photo vient s'y placer.
        if (attempt && layout.cols * layout.rows === 1 && lecture?.sure && live.current.place === at)
          setPlace(centred(at, lecture.quad, size, layout));
        live.current.onReading(pocket, lecture, !!photo);
      });
    }

    const pause = (ms: number) => new Promise((next) => setTimeout(next, ms));
    async function follow() {
      while (running) {
        await pause(40);
        if (running) await look(null);
      }
    }
    async function study() {
      // Une photo ne change pas : on ne la relit que si son cadrage a bougé.
      while (running) {
        const { place: at } = live.current;
        setSearch("on");
        let result = null;
        for (let attempt = 0; running && live.current.place === at; attempt++) {
          result = await look(attempt);
          if (!result?.more) break;
        }
        if (!running) return;
        if (result) setSearch(result.hit ? "found" : "lost");
        const seen = result?.hit ? live.current.place : at;
        while (running && live.current.place === seen) await pause(120);
      }
    }
    photo ? study() : follow();
    return () => {
      running = false;
    };
  }, [state, read, paused, photo, camera.state, camera.video, layout, ratio, zoom]);

  function open(file: File | undefined) {
    if (!file) return;
    const url = URL.createObjectURL(file), image = new Image();
    image.onload = () => {
      setPlace({ zoom: 1, dx: 0, dy: 0 });
      setPhoto({ url, image });
    };
    image.onerror = () => URL.revokeObjectURL(url);
    image.src = url;
  }
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url);
  }, [photo]);

  // Déplacer d'un doigt, agrandir à deux doigts.
  const fingers = useRef(new Map<number, { x: number; y: number }>());
  function drag(event: PointerEvent<HTMLDivElement>) {
    const before = fingers.current.get(event.pointerId);
    if (!photo || !before) return;
    const box = event.currentTarget.getBoundingClientRect();
    const others = Array.from(fingers.current).filter(([id]) => id !== event.pointerId).map(([, point]) => point);
    const now = { x: event.clientX, y: event.clientY };
    fingers.current.set(event.pointerId, now);
    setPlace((at) => {
      if (!others.length)
        return { ...at, dx: at.dx + (now.x - before.x) / box.width, dy: at.dy + (now.y - before.y) / box.height };
      const [other] = others;
      const grown = Math.hypot(now.x - other.x, now.y - other.y) / (Math.hypot(before.x - other.x, before.y - other.y) || 1);
      return { ...at, ...zoomed(at, at.zoom * grown) };
    });
  }
  const zoomed = (at: Place, wanted: number) => {
    const next = Math.min(8, Math.max(0.5, wanted)), change = next / at.zoom;
    return { zoom: next, dx: at.dx * change, dy: at.dy * change };
  };

  const button = (name: IconName, label: string, onClick: () => void, on = false) => (
    <button
      type="button"
      aria-label={label}
      aria-pressed={on}
      onClick={onClick}
      className={`flex h-11 w-11 items-center justify-center rounded-full ${on ? "bg-gold-light text-ink" : "bg-sea-deep/80 text-sail"}`}
    >
      <Icon name={name} />
    </button>
  );

  const blocked = !photo && (camera.state === "refused" || camera.state === "absent");
  return (
    <div
      className="relative mx-auto max-w-full shrink-0 touch-none select-none overflow-hidden rounded-lg border-2 border-sea-deep bg-sea-deep"
      style={{ aspectRatio: ratio, width: `calc(var(--viewfinder, 56dvh) * ${ratio})` }}
      onPointerDown={(e) => {
        if (!photo || (e.target as Element).closest("button")) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }}
      onPointerMove={drag}
      onPointerUp={(e) => fingers.current.delete(e.pointerId)}
      onPointerCancel={(e) => fingers.current.delete(e.pointerId)}
      onWheel={(e) => photo && setPlace((at) => zoomed(at, at.zoom * (e.deltaY < 0 ? 1.08 : 1 / 1.08)))}
    >
      {photo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo.url}
          alt="Ta photo"
          draggable={false}
          className="absolute inset-0 h-full w-full max-w-none object-cover transition-transform duration-200 ease-out"
          style={{ transform: `translate(${100 * place.dx}%, ${100 * place.dy}%) scale(${place.zoom})` }}
        />
      ) : (
        <video
          ref={camera.video}
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover"
          style={{ transform: `scale(${zoom})` }}
        />
      )}

      {!blocked && frames.map((frame, pocket) => {
        const state = mark?.(pocket);
        return (
          <span
            key={pocket}
            aria-hidden="true"
            style={frame}
            className={`absolute flex items-center justify-center rounded-[5%] border-2 transition-colors ${
              frames.length === 1 ? "shadow-[0_0_0_100vmax_rgba(9,32,45,.5)]" : ""
            } ${state === "found" ? "border-[#5BD08A]" : state === "doubt" ? "border-gold-light" : "border-sail/70"}`}
          >
            {state && frames.length > 1 && (
              <span className={`flex h-7 w-7 items-center justify-center rounded-full ${state === "found" ? "bg-good text-sail" : "bg-gold-light text-ink"}`}>
                <Icon name="check" className="h-4 w-4" />
              </span>
            )}
          </span>
        );
      })}

      {blocked && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center text-sail">
          <p className="text-[15px] leading-snug">
            {camera.state === "refused"
              ? "La caméra est bloquée pour ce site. Dans le navigateur : icône à gauche de l'adresse, Autorisations, Caméra, Autoriser."
              : "Aucune caméra disponible ici. Une photo marche tout aussi bien."}
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            {camera.state === "refused" && <Button onClick={camera.retry}>Réessayer</Button>}
            <Button tone="primary" className="border border-sail/40" onClick={() => input.current?.click()}>Choisir une photo</Button>
          </div>
        </div>
      )}

      <div className="absolute right-2 top-2 flex flex-col gap-2">
        {photo ? button("camera", "Revenir à la caméra", () => setPhoto(null)) : (
          <>
            {!blocked && button("photo", "Choisir une photo", () => input.current?.click())}
            {camera.torch !== null && button("torch", "Lampe", camera.light, camera.torch)}
            {camera.next && button("flip", "Changer d'objectif", camera.next)}
          </>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label="Photo à lire"
        onChange={(e) => {
          open(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {!blocked && (
        <p role="status" className="pointer-events-none absolute inset-x-0 bottom-2 mx-auto w-fit max-w-[92%] rounded-full bg-sea-deep/85 px-3 py-1 text-center text-[13px] text-sail">
          {state === "loading" ? "Préparation du scanner…"
            : state === "failed" ? reader.error ?? "Le scanner n'a pas pu se préparer. Recharge la page."
            : photo && search === "on" ? "Lecture de la photo…"
            : photo && search === "lost" ? "Rien lu : place la photo dans le cadre, avec deux doigts"
            : photo && frames.length === 1 ? "Carte trouvée"
            : !photo && camera.state === "starting" ? "Ouverture de la caméra…"
            : children}
        </p>
      )}
    </div>
  );
}
