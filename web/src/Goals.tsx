import { useState } from "react";
import type { PageProps } from "./App.tsx";
import { dueLabel, type Goal } from "./day.ts";
import { EditForm } from "./EditForm.tsx";
import { Icon } from "./Icon.tsx";

const STATUS = { active: "Active", paused: "Paused", completed: "Completed", dropped: "Dropped" };
const PRIORITY = ["Top priority", "High priority", "Normal priority", "Low priority", "Someday"];

export function Goals({ goals, date, run }: PageProps) {
  const [editing, setEditing] = useState<Goal | "new" | null>(null);

  if (editing) {
    const goal = editing === "new" ? null : editing;
    return (
      <EditForm
        table="goals"
        item={goal}
        heading={goal ? "Edit goal" : "New goal"}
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
          Details (optional)
          <textarea name="description" defaultValue={goal?.description ?? ""} maxLength={2000} rows={3} />
        </label>
        <label>
          Target date (optional)
          <input name="target_date" type="date" defaultValue={goal?.target_date ?? ""} />
        </label>
        <label>
          Priority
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

  const list = (items: Goal[]) => (
    <ul className="card">
      {items.map((g) => (
        <li key={g.id}>
          <button className="item" onClick={() => setEditing(g)}>
            <span>
              <span className="title">{g.title}</span>
              <span className="detail">
                {g.status === "active"
                  ? [PRIORITY[g.priority - 1], g.target_date && dueLabel(g.target_date, date)].filter(Boolean).join(" · ")
                  : STATUS[g.status]}
              </span>
            </span>
            <Icon name="next" />
          </button>
        </li>
      ))}
    </ul>
  );
  const active = goals.filter((g) => g.status === "active").sort((a, b) => a.priority - b.priority);
  const others = goals.filter((g) => g.status !== "active");
  return (
    <>
      <header className="row">
        <h1>Goals</h1>
        <button className="primary" onClick={() => setEditing("new")}><Icon name="plus" />New goal</button>
      </header>
      {active.length > 0
        ? list(active)
        : <div className="empty"><p>No active goals. Add one and it will show up on your Today page.</p></div>}
      {others.length > 0 && (
        <>
          <h2>Not active</h2>
          {list(others)}
        </>
      )}
    </>
  );
}
