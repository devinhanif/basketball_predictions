// Team swatches. Decorative only: a colour next to an abbreviation, never the only way to tell teams apart.
// Dark primaries are swapped for the secondary colour so they stay visible on a dark background.
const COLORS: Record<string, string> = {
  ATL: "#e03a3e",
  BOS: "#00844a",
  BKN: "#6b7078",
  CHA: "#00a3b4",
  CHI: "#ce1141",
  CLE: "#a3174c",
  DAL: "#0f77c4",
  DEN: "#fec524",
  DET: "#d6203a",
  GSW: "#ffc72c",
  HOU: "#ce1141",
  IND: "#fdbb30",
  LAC: "#1d6fd1",
  LAL: "#fdb927",
  MEM: "#5d76a9",
  MIA: "#98002e",
  MIL: "#2f8f4e",
  MIN: "#4a90c9",
  NOP: "#b4975a",
  NYK: "#f58426",
  OKC: "#007ac1",
  ORL: "#0077c0",
  PHI: "#1c78c8",
  PHX: "#e56020",
  POR: "#e03a3e",
  SAC: "#7a4cb0",
  SAS: "#8a949c",
  TOR: "#d4143d",
  UTA: "#f9a01b",
  WAS: "#e31837",
};

export function teamColor(abbr: string): string {
  return COLORS[abbr] ?? "#8a9099";
}

const rgb = (hex: string): [number, number, number] => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

/** Two team colours too close to tell apart on a win bar (HOU and CHI are both red): the bar then hatches the second one. */
export function colorsClash(a: string, b: string): boolean {
  const [r1, g1, b1] = rgb(teamColor(a));
  const [r2, g2, b2] = rgb(teamColor(b));
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2) < 90;
}
