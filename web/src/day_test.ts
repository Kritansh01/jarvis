import {
  activeGoals,
  briefing,
  clock,
  dateIn,
  daysLabel,
  dueLabel,
  type Goal,
  type Language,
  pickVoice,
  type Routine,
  routinesFor,
  splitText,
  summary,
  timeIn,
  weekday,
} from "./day.ts";

function equal(actual: unknown, expected: unknown) {
  const [a, e] = [JSON.stringify(actual), JSON.stringify(expected)];
  if (a !== e) throw new Error(`got ${a}, expected ${e}`);
}
const routine = (id: string, local_time: string, repeat_days: number[], is_active = true): Routine => ({
  id,
  title: id,
  local_time,
  repeat_days,
  is_active,
});
const goal = (
  id: string,
  priority: number,
  target_date: string | null,
  status: Goal["status"] = "active",
): Goal => ({ id, title: id, description: null, target_date, priority, status });

Deno.test("the day changes at midnight in India, not in UTC", () => {
  equal(dateIn("Asia/Kolkata", new Date("2026-12-27T18:29:00Z")), "2026-12-27");
  equal(dateIn("Asia/Kolkata", new Date("2026-12-27T18:31:00Z")), "2026-12-28");
  equal(timeIn("Asia/Kolkata", new Date("2026-12-27T18:31:00Z")), "00:01");
});

Deno.test("weekdays match the database", () => {
  equal(weekday("2026-12-27"), 7); // Sunday
  equal(weekday("2026-12-28"), 1); // Monday
});

Deno.test("times, days and due dates read well", () => {
  equal(
    ["00:05:00", "07:00:00", "12:30:00", "19:45"].map(clock),
    ["12:05 AM", "7:00 AM", "12:30 PM", "7:45 PM"],
  );
  equal(
    [[1, 2, 3, 4, 5, 6, 7], [5, 1, 2, 3, 4], [7, 6], [5, 1]].map(daysLabel),
    ["Every day", "Weekdays", "Weekends", "Mon, Fri"],
  );
  equal(
    ["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28", "2027-01-10", "2027-01-11"]
      .map((d) => dueLabel(d, "2026-12-27")),
    ["Overdue by 2 days", "Overdue by 1 day", "Due today", "1 day left", "14 days left", "By 11 Jan 2027"],
  );
});

Deno.test("only today's active routines, in time order", () => {
  const all = [
    routine("late", "20:00:00", [7]),
    routine("early", "06:00:00", [7]),
    routine("monday", "06:00:00", [1]),
    routine("off", "05:00:00", [7], false),
  ];
  equal(routinesFor("2026-12-27", all).map((r) => r.id), ["early", "late"]);
});

Deno.test("goals by priority, then date", () => {
  const all = [goal("c", 2, null), goal("b", 2, "2027-01-01"), goal("a", 1, null), goal("x", 1, null, "paused")];
  equal(activeGoals(all).map((g) => g.id), ["a", "b", "c"]);
});

Deno.test("the summary never invents anything, in every language", () => {
  equal(summary("english", null, "08:00", [], [], new Set()), "Good morning! You have no routines today.");
  const say = (language: Language) =>
    summary(
      language,
      "Sample",
      "18:00",
      [routine("Walk", "06:00:00", [7]), routine("Gym", "19:00:00", [7])],
      [goal("Java", 1, null)],
      new Set(["Walk"]),
    );
  equal(say("english"), "Good evening Sample! You have 1 routine left today: Gym at 7:00 PM. Today's focus: Java.");
  equal(say("hinglish"), "Good evening Sample! Aaj 1 routine baaki hain: 7:00 PM par Gym. Aaj ka focus: Java.");
  equal(say("hindi"), "Good evening Sample! आज 1 रूटीन बाकी हैं: 7:00 PM पर Gym। आज का फोकस: Java।");
});

Deno.test("free voice: Indian voice first, never a wrong language", () => {
  const voices = ["fr-FR", "en-US", "en_IN", "hi-IN"].map((lang) => ({ lang }));
  equal(pickVoice(voices, "english")?.lang, "en_IN");
  equal(pickVoice(voices, "hinglish")?.lang, "en_IN");
  equal(pickVoice(voices, "hindi")?.lang, "hi-IN");
  equal(pickVoice(voices.slice(0, 2), "english")?.lang, "en-US");
  equal(pickVoice(voices.slice(0, 2), "hindi"), undefined);
});

Deno.test("pasted text becomes facts without losing anything", () => {
  equal(splitText(" one \ntwo\n\n\n three \n", 100), ["one\ntwo", "three"]);
  equal(splitText("aaaa\nbbbb\ncc", 9), ["aaaa\nbbbb", "cc"]);
  equal(splitText("abcdefgh", 3), ["abc", "def", "gh"]);
  equal(splitText(" \n ", 3), []);
});

Deno.test("the summary fits the voice limit", () => {
  const long = "x".repeat(200);
  const routines = Array.from({ length: 20 }, () => ({ ...routine("r", "06:00:00", [7]), title: long }));
  const goals = [goal("g", 1, null), goal("h", 1, null)].map((g) => ({ ...g, title: long }));
  for (const language of ["english", "hinglish", "hindi"] as const) {
    const text = summary(language, "n".repeat(80), "08:00", routines, goals, new Set());
    if (text.length > 1000) throw new Error(`too long: ${text.length}`);
    const due = goals.map((g) => ({ ...g, target_date: "2026-12-28" }));
    const morning = briefing(language, "n".repeat(80), "2026-12-27", "07:00", routines, due, new Set());
    if (morning.length > 1000) throw new Error(`too long: ${morning.length}`);
  }
});

Deno.test("the morning briefing adds the date, a near deadline and one step", () => {
  const java = { ...goal("Java", 1, null), target_date: "2027-01-03" };
  equal(
    briefing("english", "Sample", "2026-12-28", "07:00", [routine("Gym", "07:30:00", [1])], [java], new Set()),
    "Good morning Sample! Today is Monday, 28 December. You have 1 routine left today: Gym at 7:30 AM. " +
      "Today's focus: Java. 6 days left for Java. One small step: give Java your first free 10 minutes.",
  );
  equal(
    briefing("hinglish", null, "2026-12-28", "07:00", [], [], new Set()),
    "Good morning! Aaj Monday, 28 December hai. Aaj ke liye koi routine nahi hai.",
  );
});
