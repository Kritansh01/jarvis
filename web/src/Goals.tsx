import { useState } from "react";
import type { PageProps } from "./App.tsx";
import { type Goal, shortDate } from "./day.ts";
import { EditForm } from "./EditForm.tsx";

const STATUS = { active: "Active", paused: "Ruka hua", completed: "Poora hua", dropped: "Chhod diya" };
const PRIORITY = ["Sabse zaroori", "Zaroori", "Normal", "Kam zaroori", "Kabhi bhi"];

export function Goals({ goals, run }: PageProps) {
  const [editing, setEditing] = useState<Goal | "new" | null>(null);

  if (editing) {
    const goal = editing === "new" ? null : editing;
    return (
      <EditForm
        table="goals"
        item={goal}
        heading={goal ? "Goal badlo" : "Naya goal"}
        run={run}
        close={() => setEditing(null)}
        values={(form) => ({
          title: String(form.get("title")).trim(),
          description: String(form.get("description")).trim() || null,
          target_date: form.get("target_date") || null,
          priority: Number(form.get("priority")),
          status: form.get("status") ?? "active",
        })}
      >
        <label>
          Goal
          <input name="title" defaultValue={goal?.title} maxLength={200} required pattern=".*\S.*" />
        </label>
        <label>
          Details
          <textarea name="description" defaultValue={goal?.description ?? ""} maxLength={2000} rows={3} />
        </label>
        <label>
          Kab tak
          <input name="target_date" type="date" defaultValue={goal?.target_date ?? ""} />
        </label>
        <label>
          Kitna zaroori
          <select name="priority" defaultValue={goal?.priority ?? 3}>
            {PRIORITY.map((label, i) => <option key={label} value={i + 1}>{label}</option>)}
          </select>
        </label>
        {goal && (
          <label>
            Status
            <select name="status" defaultValue={goal.status}>
              {Object.entries(STATUS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        )}
      </EditForm>
    );
  }

  const order = Object.keys(STATUS);
  const sorted = [...goals].sort((a, b) =>
    order.indexOf(a.status) - order.indexOf(b.status) || a.priority - b.priority
  );
  return (
    <>
      <header className="row">
        <h1>Goals</h1>
        <button className="primary" onClick={() => setEditing("new")}>Naya goal</button>
      </header>
      {!sorted.length && <p className="empty">Abhi koi goal nahi hai. Pehla goal jodo, woh roz "Aaj" page par dikhega.</p>}
      {sorted.length > 0 && (
        <ul className="card">
          {sorted.map((g) => (
            <li key={g.id}>
              <button className={g.status === "active" ? "item" : "item off"} onClick={() => setEditing(g)}>
                <span className="title">{g.title}</span>
                <span className="detail">
                  {g.status === "active" ? PRIORITY[g.priority - 1] : STATUS[g.status]}
                  {g.target_date && ` · ${shortDate(g.target_date)} tak`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
