interface DealScoreBadgeProps {
  score: number | null;
  size?: number;
  /** Ce que mesure le score, lu à voix haute. */
  label?: string;
  color?: string;
}

function scoreColor(score: number): string {
  if (score >= 75) return "#23633A";
  if (score >= 50) return "#8A5B0E"; // or foncé, lisible sur le papier
  return "#97261E";
}

export default function DealScoreBadge({ score, size = 56, label = "Score de bonne affaire", color }: DealScoreBadgeProps) {
  if (score === null) {
    return (
      <div
        className="flex items-center justify-center rounded-full border border-line-strong text-xs text-ink-soft"
        style={{ width: size, height: size }}
        title="Pas encore de prix de référence trouvé pour cette annonce"
      >
        N/A
      </div>
    );
  }

  const radius = (size - 6) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - Math.min(Math.max(score, 0), 100) / 100);
  const ink = color ?? scoreColor(score);

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`${label} : ${Math.round(score)} sur 100`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#DDCA9F" strokeWidth={4} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={ink}
          strokeWidth={4}
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-sm font-extrabold" style={{ color: ink }}>
        {Math.round(score)}
      </div>
    </div>
  );
}
