import {
  activeGoals,
  clock,
  dateIn,
  daysLabel,
  type Goal,
  hourIn,
  type Routine,
  routinesFor,
  summary,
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
  equal(hourIn("Asia/Kolkata", new Date("2026-12-27T18:31:00Z")), 0);
});

Deno.test("weekdays match the database", () => {
  equal(weekday("2026-12-27"), 7); // Sunday
  equal(weekday("2026-12-28"), 1); // Monday
});

Deno.test("times and days read well", () => {
  equal(
    ["00:05:00", "07:00:00", "12:30:00", "19:45"].map(clock),
    ["12:05 AM", "7:00 AM", "12:30 PM", "7:45 PM"],
  );
  equal(daysLabel([1, 2, 3, 4, 5, 6, 7]), "Roz");
  equal(daysLabel([5, 1]), "Som, Shukra");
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

Deno.test("the summary never invents anything", () => {
  equal(summary(null, 8, [], [], new Set()), "Good morning! Aaj ke liye koi routine nahi hai.");
  equal(
    summary(
      "Sample",
      18,
      [routine("Walk", "06:00:00", [7]), routine("Gym", "19:00:00", [7])],
      [goal("Java", 1, null)],
      new Set(["Walk"]),
    ),
    "Good evening Sample! Aaj 1 routine baaki hain: 7:00 PM par Gym. Aaj ka focus: Java.",
  );
});

Deno.test("the summary fits the voice limit", () => {
  const long = "x".repeat(200);
  const routines = Array.from({ length: 20 }, () => ({ ...routine("r", "06:00:00", [7]), title: long }));
  const goals = [goal("g", 1, null), goal("h", 1, null)].map((g) => ({ ...g, title: long }));
  const text = summary("n".repeat(80), 8, routines, goals, new Set());
  if (text.length > 1000) throw new Error(`too long: ${text.length}`);
});
