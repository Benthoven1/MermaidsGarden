#!/usr/bin/env node
// Static design check: fails on the signs of generated design that can be
// found in source. Runtime signs (one filled action per screen, pills,
// eyebrows, periods in titles, accessibility) are checked by scripts/e2e.cjs.
//
//   node scripts/check-design.mjs
//
// Rules, after the MulviumSOS design principles:
// - No emoji as icons: icons are single-stroke SVGs (lucide).
// - No gradients, except data ramps marked /* data-ramp */ on the same line.
// - No drop shadows: surfaces are flat and separated by one tone step or a
//   hairline. `none` and inset underlines (the selected-tab mark) are allowed.
// - No pill radii (999px and the like); circles (50%) are fine.
// - No hard-coded colors in components: colors come from the tokens, except
//   data colors marked /* data-color */ or held in data files.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const files = [];
(function walk(dir) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) { if (!["__tests__", "data"].includes(f)) walk(p); }
    else if (/\.(tsx|ts|css)$/.test(f)) files.push(p);
  }
})(join(root, "src"));

const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;
const problems = [];
for (const file of files) {
  const rel = relative(root, file);
  readFileSync(file, "utf8").split("\n").forEach((line, i) => {
    const at = `${rel}:${i + 1}`;
    const code = line.replace(/\/\/.*$/, "");
    if (/\.(tsx|ts)$/.test(file) && EMOJI.test(code)) problems.push(`${at}  emoji used as an icon: ${line.trim().slice(0, 90)}`);
    if (/\b(linear|radial|conic)-gradient\(/.test(line) && !line.includes("data-ramp")) problems.push(`${at}  gradient: ${line.trim().slice(0, 90)}`);
    const shadow = line.match(/box-shadow:\s*([^;}"]+)/) ?? line.match(/boxShadow:\s*"([^"]+)"/);
    if (shadow && !/^(none|inset\b)/.test(shadow[1].trim()) && !shadow[1].includes("var(--ring)")) problems.push(`${at}  drop shadow: ${shadow[0].slice(0, 80)}`);
    if (/border-radius:\s*(999|9999|[1-9]\d{2,})px|borderRadius:\s*(999|9999)/.test(line)) problems.push(`${at}  pill radius: ${line.trim().slice(0, 90)}`);
    if (/\.tsx$/.test(file) && /#[0-9a-f]{6}\b/i.test(code) && !line.includes("data-color")) problems.push(`${at}  hard-coded color in a component: ${line.trim().slice(0, 90)}`);
  });
}

if (problems.length) {
  console.log(problems.join("\n"));
  console.log(`\n${problems.length} design problem${problems.length === 1 ? "" : "s"} in ${new Set(problems.map((p) => p.split(":")[0])).size} files.`);
  process.exit(1);
}
console.log(`Design check passed: ${files.length} files, no emoji icons, gradients, drop shadows, pill radii or stray colors.`);
