import { type ReactNode, useState } from "react";
import { remove, save } from "./api.ts";
import type { PageProps } from "./App.tsx";

// The shared frame of the goal and routine forms: Save, Wapas and Delete.
export function EditForm({ table, item, heading, values, valid = true, run, close, children }: {
  table: "goals" | "routines";
  item: { id: string; title: string } | null; // null when adding a new one
  heading: string;
  values: (form: FormData) => object;
  valid?: boolean;
  run: PageProps["run"];
  close: () => void;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);

  async function act(change: () => Promise<void>) {
    setBusy(true);
    if (await run(change)) close();
    else setBusy(false);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const row = values(new FormData(e.currentTarget));
        act(() => save(table, item?.id ?? null, row));
      }}
    >
      <h1>{heading}</h1>
      {children}
      <div className="actions">
        <button className="primary" disabled={busy || !valid}>Save</button>
        <button type="button" onClick={close}>Wapas</button>
        {item && (
          <button
            type="button"
            className="danger"
            disabled={busy}
            onClick={() => {
              if (confirm(`"${item.title}" aur iska progress delete kar dein? Ye wapas nahi aayega.`)) {
                act(() => remove(table, item.id));
              }
            }}
          >
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
