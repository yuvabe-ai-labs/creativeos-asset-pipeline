// Re-draws the report from out/results.json without calling a model. Also clears one false alarm:
// the writer sometimes put the shot after the label ("HOOK: macro…"), which is the same beat.
import { readFileSync, writeFileSync } from "node:fs";
import { CATEGORY } from "./inputs.mjs";
import { report } from "./report.mjs";
const DIR = process.argv[2] ?? "typed";
const p = new URL(`./out/${DIR}/results.json`, import.meta.url);
const out = JSON.parse(readFileSync(p, "utf8"));
const all = [];
for (const r of out.results) for (const s of r.scripts) {
  for (const x of s.script.shots) x.label = x.label.split(":")[0].trim();
  const same = s.script.shots.map((x) => x.label).join() === r.concept.beats.map((b) => b.label).join();
  if (same) s.check.problems = s.check.problems.filter((m) => !m.startsWith("beats are"));
  all.push(s);
}
writeFileSync(new URL(`./out/${DIR}/report.html`, import.meta.url), report(out, (k) => CATEGORY.fields.find((f) => f.key === k).name));
const avg = (d) => (all.reduce((n, s) => n + s.scored.scores[d], 0) / all.length).toFixed(1);
console.log(all.length, "scripts; rule problems:", all.filter((s) => s.check.problems.length).length, "| idea", avg("idea"), "filmable", avg("filmable"), "true", avg("true"), "ad", avg("ad"));
