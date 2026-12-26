"use client";

import { useEffect, useRef, useState } from "react";
import { eur, eurRound } from "@/lib/format";

type Point = { day: string; value_eur: number };

const HEIGHT = 150;
const TOP = 14;
const BOTTOM = 22;

const dayLabel = (day: string, year = false) =>
  new Date(`${day}T12:00:00`).toLocaleDateString("fr-FR", {
    day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}),
  });

/** Repères ronds (1, 2, 2,5 ou 5 × 10ⁿ) qui encadrent les valeurs. */
function scale(low: number, high: number) {
  const span = Math.max(high - low, high * 0.05, 1);
  const magnitude = 10 ** Math.floor(Math.log10(span / 2));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => span / s <= 2) ?? span;
  const from = Math.max(0, Math.floor(low / step) * step);
  const ticks = [from];
  while (ticks[ticks.length - 1] < high) ticks.push(ticks[ticks.length - 1] + step);
  return ticks;
}

/** Valeur de la collection jour après jour. */
export default function ValueChart({ points }: { points: Point[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    if (!box.current) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  const values = points.map((p) => p.value_eur);
  const ticks = scale(Math.min(...values), Math.max(...values));
  const [low, high] = [ticks[0], ticks[ticks.length - 1]];
  const left = 8 + 7.2 * eurRound(high).length;
  const right = Math.max(left + 1, width - 8);
  const start = Date.parse(points[0].day);
  const duration = Math.max(1, Date.parse(points[points.length - 1].day) - start);
  const x = (p: Point) => left + ((Date.parse(p.day) - start) / duration) * (right - left);
  const y = (value: number) => TOP + (1 - (value - low) / (high - low)) * (HEIGHT - TOP - BOTTOM);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p).toFixed(1)} ${y(p.value_eur).toFixed(1)}`).join("");
  const last = points.length - 1;
  const shown = points[active ?? last];

  function follow(clientX: number) {
    const position = clientX - box.current!.getBoundingClientRect().left;
    let best = 0;
    points.forEach((p, i) => {
      if (Math.abs(x(p) - position) < Math.abs(x(points[best]) - position)) best = i;
    });
    setActive(best);
  }

  return (
    <figure>
      <figcaption className="tabular flex items-baseline justify-between gap-3 text-sm text-ink-soft">
        <span>{active === null ? "Valeur au fil des jours" : dayLabel(shown.day, true)}</span>
        <span className="font-bold text-ink">{eur(shown.value_eur)}</span>
      </figcaption>
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        aria-label="Valeur de la collection, jour par jour"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={active ?? last}
        aria-valuetext={`${dayLabel(shown.day, true)} : ${eur(shown.value_eur)}`}
        className="touch-pan-y"
        onPointerMove={(e) => follow(e.clientX)}
        onPointerDown={(e) => follow(e.clientX)}
        onPointerLeave={() => setActive(null)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          const move = e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0;
          if (!move) return;
          e.preventDefault();
          setActive(Math.max(0, Math.min(last, (active ?? last) + move)));
        }}
      >
        <svg width="100%" height={HEIGHT} aria-hidden="true" className="tabular block overflow-visible text-xs">
          {width > 0 && (
            <>
              {ticks.map((tick) => (
                <g key={tick}>
                  <line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className="stroke-line" />
                  <text x={left - 6} y={y(tick) + 4} textAnchor="end" className="fill-ink-soft">{eurRound(tick)}</text>
                </g>
              ))}
              <path d={`${line}L${x(points[last])} ${y(low)}L${x(points[0])} ${y(low)}Z`} className="fill-sea/10" />
              <path d={line} fill="none" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" className="stroke-sea" />
              <text x={left} y={HEIGHT - 4} className="fill-ink-soft">{dayLabel(points[0].day)}</text>
              <text x={right} y={HEIGHT - 4} textAnchor="end" className="fill-ink-soft">{dayLabel(points[last].day)}</text>
              {active !== null && <line x1={x(shown)} x2={x(shown)} y1={TOP} y2={y(low)} className="stroke-line-strong" />}
              <circle cx={x(shown)} cy={y(shown.value_eur)} r={4.5} strokeWidth={2} className="fill-sea stroke-card" />
            </>
          )}
        </svg>
      </div>
    </figure>
  );
}
