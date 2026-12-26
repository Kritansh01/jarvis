// Dates, sorting and the spoken summary. No network here, so it is easy to test.

export type Goal = {
  id: string;
  title: string;
  description: string | null;
  target_date: string | null;
  priority: number;
  status: "active" | "paused" | "completed" | "dropped";
};
export type Routine = {
  id: string;
  title: string;
  local_time: string;
  repeat_days: number[];
  is_active: boolean;
};
export type Progress = {
  goal_id: string | null;
  routine_id: string | null;
  completed: boolean;
};
export type Profile = {
  user_id: string;
  display_name: string | null;
  timezone: string;
  briefing_enabled: boolean;
  briefing_time: string;
  briefing_language: "hinglish" | "hindi" | "english";
};

export const DAYS = ["Som", "Mangal", "Budh", "Guru", "Shukra", "Shani", "Ravi"];

// YYYY-MM-DD in the user's timezone, not the phone's.
export function dateIn(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function hourIn(timezone: string, now = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      hourCycle: "h23",
    }).format(now),
  );
}

// 1 = Monday ... 7 = Sunday, the same as repeat_days in the database.
export function weekday(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}

export function clock(time: string): string {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

export function daysLabel(days: number[]): string {
  if (days.length === 7) return "Roz";
  return [...days].sort((a, b) => a - b).map((d) => DAYS[d - 1]).join(", ");
}

export function routinesFor(date: string, routines: Routine[]): Routine[] {
  return routines
    .filter((r) => r.is_active && r.repeat_days.includes(weekday(date)))
    .sort((a, b) => a.local_time.localeCompare(b.local_time));
}

export function activeGoals(goals: Goal[]): Goal[] {
  return goals
    .filter((g) => g.status === "active")
    .sort((a, b) =>
      a.priority - b.priority ||
      (a.target_date ?? "9999").localeCompare(b.target_date ?? "9999")
    );
}

export function greeting(hour: number): string {
  if (hour >= 4 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

// Says only what is really saved. Kept short because every character costs voice credits.
export function summary(
  name: string | null,
  hour: number,
  routines: Routine[],
  goals: Goal[],
  done: Set<string>,
): string {
  const short = (s: string) => s.length > 60 ? `${s.slice(0, 57)}...` : s;
  const parts = [`${greeting(hour)}${name ? ` ${name}` : ""}!`];
  const left = routines.filter((r) => !done.has(r.id));
  if (!routines.length) {
    parts.push("Aaj ke liye koi routine nahi hai.");
  } else if (!left.length) {
    parts.push("Aaj ke saare routines poore ho gaye. Bahut badhiya!");
  } else {
    const list = left.slice(0, 4).map((r) => `${clock(r.local_time)} par ${short(r.title)}`);
    const more = left.length > 4 ? ", aur kuch aur" : "";
    parts.push(`Aaj ${left.length} routine baaki hain: ${list.join(", ")}${more}.`);
  }
  if (goals.length) {
    parts.push(`Aaj ka focus: ${goals.slice(0, 2).map((g) => short(g.title)).join(", aur ")}.`);
  }
  return parts.join(" ");
}

export function shortDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
