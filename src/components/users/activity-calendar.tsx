import { problemDifficulties, type ProblemDifficulty, type ProfileActivity } from "@/lib/practice";

const shades: Record<ProblemDifficulty, readonly [string, string, string, string]> = {
  Easy: ["#a7f3d0", "#34d399", "#059669", "#065f46"],
  Medium: ["#fde68a", "#fbbf24", "#d97706", "#92400e"],
  Hard: ["#fecdd3", "#fb7185", "#e11d48", "#9f1239"],
};
const bands = ["1", "2", "3–4", "5+"] as const;
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const monthName = new Intl.DateTimeFormat("en", { month: "short", timeZone: "UTC" });

export function ActivityCalendar({ activity, isMock = false }: { activity: ProfileActivity; isMock?: boolean }) {
  const { days, currentStreak, longestStreak } = activity;
  const offset = new Date(days[0].date).getUTCDay();
  const monthLabels: { key: string; column: number; label: string }[] = [];

  for (let index = 0; index < days.length; index++) {
    const { date } = days[index];
    if (!date.endsWith("-01")) continue;
    const column = 2 + Math.floor((index + offset) / 7);
    monthLabels.push({ key: date, column, label: monthName.format(new Date(date)) });
  }
  if (!monthLabels[0] || monthLabels[0].column - 2 >= 3) {
    monthLabels.unshift({
      key: `${days[0].date}-start`,
      column: 2,
      label: monthName.format(new Date(days[0].date)),
    });
  }

  return (
    <section aria-labelledby="activity-heading" className="min-w-0 space-y-4">
      <div className="space-y-1">
        <h2 id="activity-heading" className="section-heading">Practice activity</h2>
        <p className="text-sm text-muted">
          {days[0].date} to {days[days.length - 1].date} · Profile owner’s local dates
          {isMock && " · Sample activity"}
        </p>
      </div>
      <div
        role="region"
        aria-label="Daily practice activity heatmap. Scroll horizontally on small screens."
        tabIndex={0}
        className="max-w-full overflow-x-auto rounded-md border border-border p-3"
      >
        <div className="grid w-max grid-cols-[2.25rem_repeat(53,0.875rem)] grid-rows-[1.25rem_repeat(7,0.875rem)] gap-0.5 pr-6 text-xs">
          {monthLabels.map(({ key, column, label }) => (
            <span
              key={key}
              aria-hidden="true"
              className="whitespace-nowrap text-muted"
              style={{ gridColumn: column, gridRow: 1 }}
            >
              {label}
            </span>
          ))}
          {weekdays.map((day, index) => (
            <span
              key={day}
              aria-hidden="true"
              className="text-muted"
              style={{ gridColumn: 1, gridRow: index + 2 }}
            >
              {day}
            </span>
          ))}
          {days.map(({ date, solved, difficulty }, index) => {
            const position = index + offset;
            const column = 2 + Math.floor(position / 7);
            const band = solved >= 5 ? 3 : solved >= 3 ? 2 : solved - 1;
            const label = solved === 0
              ? `${date}: No problems solved.`
              : `${date}: ${solved} distinct ${solved === 1 ? "problem" : "problems"} solved. Highest difficulty: ${difficulty}.`;
            return (
              <span
                key={date}
                role="img"
                aria-label={label}
                title={label}
                className="rounded-[3px] bg-border"
                style={{
                  gridColumn: column,
                  gridRow: 2 + (position % 7),
                  backgroundColor: difficulty ? shades[difficulty][band] : undefined,
                }}
              />
            );
          })}
        </div>
      </div>
      <div className="space-y-1.5 text-xs text-muted">
        <p>Colour family shows the highest difficulty solved that day. Darker shades mean more distinct problems solved.</p>
        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
          <span className="inline-flex items-center gap-1">
            <i aria-hidden="true" className="size-3 rounded-sm bg-border" />
            No solves
          </span>
          {problemDifficulties.map((level) => (
            <span key={level} className="inline-flex items-center gap-1.5">
              <span className="font-bold text-foreground">{level}</span>
              {bands.map((band, index) => (
                <span key={band} className="inline-flex items-center gap-0.5">
                  <i aria-hidden="true" className="size-3 rounded-sm" style={{ backgroundColor: shades[level][index] }} />
                  {band}
                </span>
              ))}
            </span>
          ))}
        </div>
      </div>
      <dl className="flex flex-wrap gap-x-10 gap-y-2 border-t border-border pt-4">
        {([
          ["Current streak", currentStreak],
          ["Longest streak", longestStreak],
        ] as const).map(([label, value]) => (
          <div key={label}>
            <dt className="text-sm text-muted">{label}</dt>
            <dd className="mt-0.5 text-lg font-bold tabular-nums">
              {value} {value === 1 ? "day" : "days"}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
