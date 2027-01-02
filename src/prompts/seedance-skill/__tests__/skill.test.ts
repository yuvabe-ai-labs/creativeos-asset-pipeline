import { describe, it, expect } from "vitest";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { SEEDANCE_SKILL, SEEDANCE_SKILL_VERSION, skillForModel } from "../index";

// D744 — the text a model is given is Seedance's own skill file, word for word, less one section.
// After the skill file changes, regenerate text.ts:
//   UPDATE_SKILL=1 npx vitest run src/prompts/seedance-skill
const dir = resolve(process.cwd(), "src/prompts/seedance-skill");
const md = readFileSync(resolve(dir, "SKILL.md"), "utf8");

const HEADER = [
  "// GENERATED from SKILL.md (Seedance's own prompt skill, sd25-pe), one entry per line, so a change",
  "// to the skill reads as a line diff. Never edit by hand. Regenerate with:",
  "//   UPDATE_SKILL=1 npx vitest run src/prompts/seedance-skill",
  "// The skill's file carries no licence line (a known risk, recorded in the D744 spec).",
];

describe("Seedance's prompt skill (D744)", () => {
  it("leaves out only the self-update section", () => {
    const text = skillForModel(md);
    expect(text).not.toContain("## Self-update before triggering");
    expect(text).not.toContain("could not automatically update");
    expect(text).toContain("# Seedance 2.5 Prompt Optimizer\n\n## Purpose");
    // Every other line of the file is there, in order.
    const kept = md.replace(/\r\n/g, "\n").split("\n").filter((_, i, all) => i < all.indexOf("## Self-update before triggering") || i >= all.indexOf("## Purpose"));
    expect(text.split("\n")).toEqual(kept);
  });

  it("is the text in the code", () => {
    const text = skillForModel(md);
    if (process.env.UPDATE_SKILL === "1") {
      const lines = text.split("\n").map((line) => `  ${JSON.stringify(line)},`);
      writeFileSync(resolve(dir, "text.ts"), [...HEADER, "export const SKILL_LINES: readonly string[] = [", ...lines, "];", ""].join("\n"));
      return;
    }
    expect(SEEDANCE_SKILL).toBe(text);
  });

  it("names the version in the file", () => {
    expect(md).toContain("skill_version: 0.1.1");
    expect(SEEDANCE_SKILL_VERSION).toBe("sd25-pe 0.1.1");
  });
});
