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
export type Language = "hinglish" | "hindi" | "english";
export type Profile = {
  user_id: string;
  display_name: string | null;
  timezone: string;
  briefing_enabled: boolean;
  briefing_time: string;
  briefing_language: Language;
  premium_voice: boolean; // the user's switch for the ElevenLabs voice; without approval it is a request
  voice_approved: boolean; // set by the owner, because ElevenLabs uses paid credits
  is_owner: boolean;
  ai_consent: boolean; // agreed that questions go to the free Gemini service
};

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// YYYY-MM-DD in the user's timezone, not the phone's.
export function dateIn(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

// HH:MM in the user's timezone.
export function timeIn(timezone: string, now = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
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
  const sorted = [...days].sort((a, b) => a - b);
  const key = sorted.join("");
  if (key === "1234567") return "Every day";
  if (key === "12345") return "Weekdays";
  if (key === "67") return "Weekends";
  return sorted.map((d) => DAYS[d - 1]).join(", ");
}

export function longDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function dueLabel(target: string, today: string): string {
  const days = Math.round((Date.parse(target) - Date.parse(today)) / 86_400_000);
  if (days < 0) return `Overdue by ${-days} ${days === -1 ? "day" : "days"}`;
  if (days === 0) return "Due today";
  if (days <= 14) return `${days} ${days === 1 ? "day" : "days"} left`;
  const date = new Date(`${target}T00:00:00Z`).toLocaleDateString("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `By ${date}`;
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

// Cuts pasted text into facts of at most `max` characters, at paragraphs, then lines, then anywhere.
export function splitText(text: string, max: number): string[] {
  const parts: string[] = [];
  for (const paragraph of text.split(/\n\s*\n/)) {
    let current = "";
    for (let line of paragraph.split("\n").map((l) => l.trim()).filter(Boolean)) {
      if (current && current.length + line.length + 1 > max) {
        parts.push(current);
        current = "";
      }
      for (; line.length > max; line = line.slice(max)) parts.push(line.slice(0, max));
      current = current ? `${current}\n${line}` : line;
    }
    if (current) parts.push(current);
  }
  return parts;
}

export function greeting(time: string): string {
  const hour = Number(time.slice(0, 2));
  if (hour >= 4 && hour < 12) return "Good morning";
  if (hour >= 12 && hour < 17) return "Good afternoon";
  return "Good evening";
}

type Phrases = {
  none: string;
  allDone: string;
  item: (time: string, title: string) => string;
  left: (count: number, list: string) => string;
  more: string;
  and: string;
  focus: (goals: string) => string;
  today: (date: string) => string;
  due: (goal: string, days: number) => string;
  tip: (goal: string) => string;
};
const PHRASES: Record<Language, Phrases> = {
  english: {
    none: "You have no routines today.",
    allDone: "All of today's routines are done. Well done!",
    item: (time, title) => `${title} at ${time}`,
    left: (n, list) => `You have ${n} ${n === 1 ? "routine" : "routines"} left today: ${list}.`,
    more: ", and more",
    and: ", and ",
    focus: (goals) => `Today's focus: ${goals}.`,
    today: (date) => `Today is ${date}.`,
    due: (goal, n) => n === 0 ? `${goal} is due today.` : `${n} ${n === 1 ? "day" : "days"} left for ${goal}.`,
    tip: (goal) => `One small step: give ${goal} your first free 10 minutes.`,
  },
  hinglish: {
    none: "Aaj ke liye koi routine nahi hai.",
    allDone: "Aaj ke saare routines poore ho gaye. Bahut badhiya!",
    item: (time, title) => `${time} par ${title}`,
    left: (n, list) => `Aaj ${n} routine baaki hain: ${list}.`,
    more: ", aur kuch aur",
    and: ", aur ",
    focus: (goals) => `Aaj ka focus: ${goals}.`,
    today: (date) => `Aaj ${date} hai.`,
    due: (goal, n) => n === 0 ? `${goal} ka aaj aakhri din hai.` : `${goal} ke liye ${n} din bache hain.`,
    tip: (goal) => `Chhota kadam: apne pehle khaali 10 minute ${goal} ko do.`,
  },
  hindi: {
    none: "आज के लिए कोई रूटीन नहीं है।",
    allDone: "आज के सारे रूटीन पूरे हो गए। बहुत बढ़िया!",
    item: (time, title) => `${time} पर ${title}`,
    left: (n, list) => `आज ${n} रूटीन बाकी हैं: ${list}।`,
    more: ", और कुछ और",
    and: ", और ",
    focus: (goals) => `आज का फोकस: ${goals}।`,
    today: (date) => `आज ${date} है।`,
    due: (goal, n) => n === 0 ? `${goal} का आज आख़िरी दिन है।` : `${goal} के लिए ${n} दिन बचे हैं।`,
    tip: (goal) => `छोटा कदम: अपने पहले खाली 10 मिनट ${goal} को दें।`,
  },
};

// Hinglish is written in Roman letters, which only an English voice can read.
export const SPEECH_LANG: Record<Language, string> = { english: "en-IN", hinglish: "en-IN", hindi: "hi-IN" };

// The best installed voice: the exact language first, then the same language from another country.
export function pickVoice<V extends { lang: string }>(voices: V[], language: Language): V | undefined {
  const want = SPEECH_LANG[language].toLowerCase();
  const lang = (v: V) => v.lang.toLowerCase().replace("_", "-"); // Android writes en_IN
  return voices.find((v) => lang(v) === want) ?? voices.find((v) => lang(v).split("-")[0] === want.split("-")[0]);
}

const short = (s: string) => s.length > 60 ? `${s.slice(0, 57)}...` : s;

// What Jarvis says. Only what is really saved, and short: every character costs voice credits.
export function summary(
  language: Language,
  name: string | null,
  time: string,
  routines: Routine[],
  goals: Goal[],
  done: Set<string>,
  intro = "", // said right after the greeting
): string {
  const say = PHRASES[language];
  const parts = [`${greeting(time)}${name ? ` ${name}` : ""}!`];
  if (intro) parts.push(intro);
  const left = routines.filter((r) => !done.has(r.id));
  if (!routines.length) {
    parts.push(say.none);
  } else if (!left.length) {
    parts.push(say.allDone);
  } else {
    const list = left.slice(0, 4).map((r) => say.item(clock(r.local_time), short(r.title))).join(", ");
    parts.push(say.left(left.length, list + (left.length > 4 ? say.more : "")));
  }
  if (goals.length) {
    parts.push(say.focus(goals.slice(0, 2).map((g) => short(g.title)).join(say.and)));
  }
  return parts.join(" ");
}

// The morning briefing: the summary plus the date, a goal that is due soon and one small step.
export function briefing(
  language: Language,
  name: string | null,
  date: string,
  time: string,
  routines: Routine[],
  goals: Goal[],
  done: Set<string>,
): string {
  const say = PHRASES[language];
  const spokenDate = new Date(`${date}T00:00:00Z`).toLocaleDateString(SPEECH_LANG[language], {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const parts = [summary(language, name, time, routines, goals, done, say.today(spokenDate))];
  const daysLeft = (g: Goal) => g.target_date ? (Date.parse(g.target_date) - Date.parse(date)) / 86_400_000 : -1;
  const due = goals.filter((g) => daysLeft(g) >= 0 && daysLeft(g) <= 14).sort((a, b) => daysLeft(a) - daysLeft(b))[0];
  if (due) parts.push(say.due(short(due.title), daysLeft(due)));
  if (goals.length) parts.push(say.tip(short(goals[0].title)));
  return parts.join(" ");
}
