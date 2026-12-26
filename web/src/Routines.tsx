import { useState } from "react";
import type { PageProps } from "./App.tsx";
import { clock, DAYS, daysLabel, type Routine } from "./day.ts";
import { EditForm } from "./EditForm.tsx";

const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

export function Routines({ routines, profile, run }: PageProps) {
  const [editing, setEditing] = useState<Routine | "new" | null>(null);
  const [days, setDays] = useState(EVERY_DAY);

  function open(target: Routine | "new") {
    setDays(target === "new" ? EVERY_DAY : target.repeat_days);
    setEditing(target);
  }

  if (editing) {
    const routine = editing === "new" ? null : editing;
    return (
      <EditForm
        table="routines"
        item={routine}
        heading={routine ? "Routine badlo" : "Nayi routine"}
        valid={days.length > 0}
        run={run}
        close={() => setEditing(null)}
        values={(form) => ({
          title: String(form.get("title")).trim(),
          local_time: form.get("local_time"),
          repeat_days: [...days].sort((a, b) => a - b),
          is_active: form.get("is_active") === "on",
          timezone: profile.timezone,
        })}
      >
        <label>
          Routine
          <input name="title" defaultValue={routine?.title} maxLength={200} required pattern=".*\S.*" />
        </label>
        <label>
          Time
          <input name="local_time" type="time" defaultValue={routine?.local_time.slice(0, 5) ?? "07:00"} required />
        </label>
        <fieldset>
          <legend>Kaunse din</legend>
          <div className="days">
            {DAYS.map((label, i) => (
              <label key={label}>
                <input
                  type="checkbox"
                  checked={days.includes(i + 1)}
                  onChange={(e) => setDays(e.target.checked ? [...days, i + 1] : days.filter((d) => d !== i + 1))}
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          {!days.length && <p className="error">Kam se kam ek din chuno.</p>}
        </fieldset>
        <label className="switch">
          <input name="is_active" type="checkbox" defaultChecked={routine?.is_active ?? true} />
          Routine chalu hai
        </label>
      </EditForm>
    );
  }

  return (
    <>
      <header className="row">
        <h1>Routines</h1>
        <button className="primary" onClick={() => open("new")}>Nayi routine</button>
      </header>
      {!routines.length && (
        <p className="empty">Abhi koi routine nahi hai. Jaise: subah 6:30 exercise, raat 10 baje reading.</p>
      )}
      {routines.length > 0 && (
        <ul className="card">
          {routines.map((r) => (
            <li key={r.id}>
              <button className={r.is_active ? "item" : "item off"} onClick={() => open(r)}>
                <span className="title">{r.title}</span>
                <span className="detail">
                  {clock(r.local_time)} · {daysLabel(r.repeat_days)}
                  {!r.is_active && " · Band"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
