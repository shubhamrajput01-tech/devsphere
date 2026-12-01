"use client";

import { cn } from "@/lib/utils";

type Day = { date: string; count: number };

const LEVELS = [
  "bg-surface-raised",
  "bg-brand-500/25",
  "bg-brand-500/50",
  "bg-brand-500/75",
  "bg-brand-500",
];

function level(count: number) {
  if (count === 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

export function ContributionHeatmap({ days }: { days: Day[] }) {
  const first = new Date(`${days[0]?.date || new Date().toISOString().slice(0, 10)}T00:00:00Z`);
  const pad = first.getUTCDay();
  const cells: (Day | null)[] = [...Array(pad).fill(null), ...days];
  const weeks: (Day | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  const total = days.reduce((sum, day) => sum + day.count, 0);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-xs text-fg-muted">{total} submissions in the last year</p>
        <div className="flex items-center gap-1 text-[10px] text-fg-subtle">
          Less
          {LEVELS.map((tone, index) => (
            <span key={index} className={cn("h-2.5 w-2.5 rounded-[3px]", tone)} />
          ))}
          More
        </div>
      </div>
      <div className="overflow-x-auto pb-1">
        <div className="flex min-w-max gap-[3px]">
          {weeks.map((week, index) => (
            <div key={index} className="flex flex-col gap-[3px]">
              {Array.from({ length: 7 }).map((_, dayIndex) => {
                const day = week[dayIndex];
                return (
                  <span
                    key={dayIndex}
                    title={day ? `${day.date}: ${day.count} submission${day.count === 1 ? "" : "s"}` : ""}
                    className={cn(
                      "h-[11px] w-[11px] rounded-[3px]",
                      day ? LEVELS[level(day.count)] : "bg-transparent",
                    )}
                  />
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
