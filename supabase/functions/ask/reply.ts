// Reads the JSON reply of the AI. Its content is not trusted: anything that does not fit the
// database rules is dropped here.

export type Suggestion =
  | { type: "routine"; title: string; time: string; days: number[] }
  | {
    type: "goal";
    title: string;
    description: string | null;
    target_date: string | null;
    priority: number;
  };
export type Reply = {
  answer: string;
  title: string; // name for a new chat, or empty
  suggestions: Suggestion[];
  memories: string[];
};

const MAX_ANSWER = 6000;
const list = (value: unknown): unknown[] => Array.isArray(value) ? value : [];

function shortText(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\d$/.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function readRoutine(
  // deno-lint-ignore no-explicit-any
  r: any,
): Extract<Suggestion, { type: "routine" }> | null {
  const title = shortText(r?.title, 200);
  const days = [...new Set(list(r?.days))]
    .filter((d): d is number =>
      Number.isInteger(d) && Number(d) >= 1 && Number(d) <= 7
    )
    .sort((a, b) => a - b);
  const valid = title && days.length && typeof r.time === "string" &&
    /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time);
  return valid ? { type: "routine", title, time: r.time, days } : null;
}

// deno-lint-ignore no-explicit-any
export function readGoal(g: any): Suggestion | null {
  const title = shortText(g?.title, 200);
  if (!title) return null;
  const priority = Number.isInteger(g.priority) && g.priority >= 1 &&
      g.priority <= 5
    ? g.priority
    : 3;
  return {
    type: "goal",
    title,
    description: shortText(g.description, 2000) || null,
    target_date: isDate(g.target_date) ? g.target_date : null,
    priority,
  };
}

// Returns null when there is no usable answer.
export function readReply(text: string): Reply | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  // deno-lint-ignore no-explicit-any
  let json: any = null;
  try {
    json = JSON.parse(text.slice(start, end + 1));
  } catch { /* handled below */ }
  if (!json) {
    // A plain sentence is still an answer. Broken JSON is not something to read aloud.
    const plain = text.trim();
    if (!plain || /^(\{|```)/.test(plain)) return null;
    return {
      answer: plain.slice(0, MAX_ANSWER),
      title: "",
      suggestions: [],
      memories: [],
    };
  }
  const answer = shortText(json.answer, MAX_ANSWER);
  if (!answer) return null;
  return {
    answer,
    title: shortText(json.title, 60),
    suggestions: [
      ...list(json.goals).slice(0, 5).map(readGoal),
      ...list(json.routines).slice(0, 20).map(readRoutine),
    ].filter((s) => s !== null),
    memories: list(json.remember).slice(0, 10).map((m) => shortText(m, 500))
      .filter(Boolean),
  };
}
