const periods = [
  {
    start: 5,
    label: "Breakfast",
    match: /dosa|idli|upma|vada|paratha|sprouts/i,
  },
  {
    start: 11,
    label: "Lunch",
    match: /biryani|thali|khichdi|rice|bowl|dal|paneer/i,
  },
  {
    start: 16,
    label: "Tea time",
    match: /chaat|pav|puri|vada|roll|dabeli|brownie/i,
  },
  {
    start: 19,
    label: "Dinner",
    match: /biryani|thali|paneer|chicken|dal|khichdi|noodles/i,
  },
  {
    start: 22,
    label: "Late night",
    match: /roll|dosa|noodles|rice|khichdi|pav/i,
  },
];
export function mealPeriod(date = new Date()) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(date),
  );
  return periods.findLast((p) => hour >= p.start) ?? periods.at(-1);
}
