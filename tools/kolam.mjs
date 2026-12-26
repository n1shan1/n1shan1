/**
 * Draws the kolam of the day as an SVG. It needs nothing but Node.
 *
 *   node tools/kolam.mjs out.svg              today, in Chennai
 *   node tools/kolam.mjs out.svg 2027-01-14   another day
 *
 * A kolam is a line around a grid of dots. The line runs diagonally between the midpoints of
 * neighbouring dots. At a midpoint it either crosses or turns, and at the edge it always turns.
 * Of all the ways to choose, 544 look the same after a quarter turn and are drawn with one line.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { pathToFileURL } from "node:url";

const key = (x, y) => `${x},${y}`;
const dotsFromRows = (rows) => rows.flatMap((count, row) => Array.from({ length: count }, (_, i) => [2 * i - (count - 1), 2 * row - (rows.length - 1)]));
const GRIDS = [[1, 3, 5, 7, 5, 3, 1], [5, 5, 5, 5, 5]].map(dotsFromRows);

/** The midpoints with a dot on both sides, where the line can cross or turn. */
function crossings(dots) {
  const has = new Set(dots.map(([x, y]) => key(x, y)));
  return dots.flatMap(([x, y]) => [...(has.has(key(x + 2, y)) ? [[x + 1, y]] : []), ...(has.has(key(x, y + 2)) ? [[x, y + 1]] : [])]);
}

/** Follows the line until all of it is drawn. One list of points for each closed loop. */
function trace(dots, turns) {
  const has = new Set(dots.map(([x, y]) => key(x, y)));
  const inner = new Set(crossings(dots).map(([x, y]) => key(x, y)));
  const drawn = new Set();
  const loops = [];
  const starts = dots.flatMap(([x, y]) => [[[x - 1, y], [1, 1]], [[x - 1, y], [1, -1]], [[x + 1, y], [-1, 1]], [[x + 1, y], [-1, -1]]]);
  for (const [start, direction] of starts) {
    const loop = [];
    let at = start;
    let [dx, dy] = direction;
    for (;;) {
      const next = [at[0] + dx, at[1] + dy];
      const id = [key(...at), key(...next)].sort().join("|");
      if (drawn.has(id)) break;
      drawn.add(id);
      const horizontal = has.has(key(next[0] - 1, next[1])) || has.has(key(next[0] + 1, next[1]));
      if (!inner.has(key(...next))) {
        loop.push({ at: next, way: horizontal ? [0, dy] : [dx, 0] });
        if (horizontal) dx = -dx; else dy = -dy;
      } else if (turns.has(key(...next))) {
        const gap = 0.3; // Two strands pass here without touching, so each keeps to its own side.
        loop.push(horizontal ? { at: [next[0], next[1] - dy * gap], way: [dx, 0] } : { at: [next[0] - dx * gap, next[1]], way: [0, dy] });
        if (horizontal) dy = -dy; else dx = -dx;
      } else loop.push({ at: next, way: [dx * Math.SQRT1_2, dy * Math.SQRT1_2] });
      at = next;
    }
    if (loop.length) loops.push(loop);
  }
  return loops;
}

/** Every choice of turns that keeps its look after a quarter turn and gives a single line. */
function oneLinePatterns(dots) {
  const groups = new Map();
  for (const [x, y] of crossings(dots)) {
    const members = [...new Set([[x, y], [-y, x], [-x, -y], [y, -x]].map((p) => key(...p)))].sort();
    groups.set(members[0], members);
  }
  const all = [...groups.values()];
  return Array.from({ length: 1 << all.length }, (_, mask) => all.filter((_, i) => mask & (1 << i)).flat())
    .filter((turns) => trace(dots, new Set(turns)).length === 1);
}

/** The line as curves, `size` units for each step of the grid. */
export function linePath(dots, turns, [cx, cy], size) {
  const [loop] = trace(dots, new Set(turns));
  const point = (x, y) => `${(cx + x * size).toFixed(1)} ${(cy + y * size).toFixed(1)}`;
  return loop.reduce((d, { at: a, way: wa }, i) => {
    const { at: b, way: wb } = loop[(i + 1) % loop.length];
    const pull = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.42;
    return `${d}C${point(a[0] + wa[0] * pull, a[1] + wa[1] * pull)} ${point(b[0] - wb[0] * pull, b[1] - wb[1] * pull)} ${point(...b)}`;
  }, `M${point(...loop[0].at)}`);
}

const PATTERNS = GRIDS.flatMap((dots) => oneLinePatterns(dots).map((turns) => ({ dots, turns })));
export const COUNT = PATTERNS.length;

/** Whole days since 1970 for a date written as 2026-12-26. */
export const dayNumber = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 864e5);
/** 211 shares no divisor with 544, so every pattern has its turn before one comes back. */
export const patternOf = (iso) => (dayNumber(iso) * 211) % COUNT;

const GROUNDS = [
  { ground: "#9b2c1e", line: "#fbfbf6", dots: "#ffc02e" },
  { ground: "#1f2470", line: "#fbfbf6", dots: "#ffa6b7" },
  { ground: "#0e5a46", line: "#fbfbf6", dots: "#ffc02e" },
  { ground: "#ffa6b7", line: "#1f2470", dots: "#9b2c1e" },
];

const letters = JSON.parse(readFileSync(new URL("./letters.json", import.meta.url), "utf8"));
/** Text as outlines, because a picture on GitHub can't load a typeface. */
function words(text, x, y, size, set) {
  const k = size / letters.em;
  let at = x;
  return [...text].map((c) => {
    const [advance, d] = letters[set][c];
    const out = d && `<path transform="translate(${at.toFixed(1)} ${y}) scale(${k.toFixed(4)} ${(-k).toFixed(4)})" d="${d}"/>`;
    at += advance * k;
    return out;
  }).join("");
}

export function draw(iso) {
  const { dots, turns } = PATTERNS[patternOf(iso)];
  const look = GROUNDS[dayNumber(iso) % GROUNDS.length];
  const date = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`)).replace(",", "");
  const reach = Math.max(...dots.map(([x, y]) => Math.max(Math.abs(x), Math.abs(y)))) + 1;
  const square = dots.some(([x, y]) => x && Math.abs(x) === Math.abs(y) && Math.abs(x) + 1 === reach);
  const [cx, cy, size] = [1000, 270, (square ? 196 : 232) / reach];
  // People set the dots first and draw the line afterwards. So does this.
  const order = [...dots].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const grid = order.map(([x, y], i) => `<circle style="--i:${i}" cx="${(cx + x * size).toFixed(1)}" cy="${(cy + y * size).toFixed(1)}" r="5.5"/>`).join("");
  const d = linePath(dots, turns, [cx, cy], size);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 540" role="img" aria-label="Nishant Dev, ${date}. A kolam drawn with one line around 25 dots.">
<style>
.l{fill:none;stroke:${look.line};stroke-width:5.5;stroke-linecap:round;stroke-linejoin:round}
.s{fill:none;stroke:${look.dots};stroke-width:5.5;stroke-linecap:round;opacity:0}
circle{fill:${look.dots};transform-box:fill-box;transform-origin:center}
@media (prefers-reduced-motion:no-preference){
circle{animation:dot .4s cubic-bezier(.23,1,.32,1) calc(.2s + var(--i)*50ms) backwards}
.l{stroke-dasharray:1 1;animation:draw 5.5s cubic-bezier(.77,0,.175,1) 1.7s backwards}
.s{stroke-dasharray:.03 .97;animation:run 14s linear 7.4s infinite,show .6s ease 7.4s forwards}
@keyframes dot{from{transform:scale(0)}}
@keyframes draw{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes run{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
@keyframes show{to{opacity:1}}
}
</style>
<rect width="1280" height="540" rx="24" fill="${look.ground}"/>
<g fill="${look.line}">${words("Nishant", 72, 232, 150, "bold")}${words("Dev", 72, 380, 150, "bold")}${words(date, 76, 460, 46, "text")}</g>
${grid}
<path class="l" pathLength="1" d="${d}"/>
<path class="s" pathLength="1" d="${d}"/>
</svg>
`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [out = "kolam.svg", iso = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())] = process.argv.slice(2);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, draw(iso));
  console.log(`${out}: pattern ${patternOf(iso) + 1} of ${COUNT} for ${iso}`);
}
