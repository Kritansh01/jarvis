const PATHS = {
  today: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M8.5 12.2l2.4 2.4 4.6-4.8",
  goals: "M6 21V4M6 5h11l-2.5 4L17 13H6",
  routines: "M4 12a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 7.5V12l3 2",
  ask: "M5 5h14v11h-7l-4 4v-4H5z",
  mic: "M9 7a3 3 0 0 1 6 0v4a3 3 0 0 1-6 0zM6 11a6 6 0 0 0 12 0M12 17v3",
  send: "M12 19V5M6 11l6-6 6 6",
  settings: "M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0a2 2 0 1 0-4 0",
  voice: "M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4",
  plus: "M12 5v14M5 12h14",
  back: "M14.5 6l-6 6 6 6",
  next: "M9.5 6l6 6-6 6",
};

export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
