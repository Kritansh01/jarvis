import { useState } from "react";
import { finishSuggestions, save, type Suggestion } from "./api.ts";
import type { PageProps } from "./App.tsx";
import { clock, daysLabel, longDate } from "./day.ts";

// Routines and goals that Jarvis suggested. Nothing is added until the user taps Save.
export function Suggestions({ turnId, items, timezone, run, done }: {
  turnId: number;
  items: Suggestion[];
  timezone: string;
  run: PageProps["run"];
  done: () => Promise<void>;
}) {
  const [skipped, setSkipped] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const chosen = items.filter((_, i) => !skipped.has(i));

  async function finish(rows: Suggestion[]) {
    setBusy(true);
    const ok = await run(async () => {
      // Marked first, so that a second tap or a lost connection cannot add everything twice.
      await finishSuggestions(turnId);
      for (const s of rows) {
        await (s.type === "routine"
          ? save("routines", null, { title: s.title, local_time: s.time, repeat_days: s.days, timezone })
          : save("goals", null, {
            title: s.title,
            description: s.description,
            target_date: s.target_date,
            priority: s.priority,
          }));
      }
    });
    if (ok) await done();
    setBusy(false);
  }

  return (
    <div className="suggestions">
      <p className="hero-title">Add to your app?</p>
      <ul className="card">
        {items.map((s, i) => (
          <li key={i}>
            <label className="tick pick">
              <input
                type="checkbox"
                checked={!skipped.has(i)}
                disabled={busy}
                onChange={() => {
                  const next = new Set(skipped);
                  if (!next.delete(i)) next.add(i);
                  setSkipped(next);
                }}
              />
              <span>
                <span className="title">{s.title}</span>
                <span className="detail">
                  {s.type === "routine"
                    ? `${clock(s.time)} · ${daysLabel(s.days)}`
                    : s.target_date
                    ? `Goal · by ${longDate(s.target_date)}`
                    : "Goal"}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="choices">
        <button className="primary" disabled={busy || !chosen.length} onClick={() => finish(chosen)}>
          {busy ? "Saving..." : `Save ${chosen.length}`}
        </button>
        <button disabled={busy} onClick={() => finish([])}>No thanks</button>
      </div>
    </div>
  );
}
