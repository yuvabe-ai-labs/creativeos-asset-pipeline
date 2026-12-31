import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// The worker image must be able to finish a reel (D723): Chrome, HyperFrames and the page's files.
const root = process.cwd();
const config = readFileSync(path.join(root, "trigger.config.ts"), "utf8");
const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

describe("the worker image for finishing a reel", () => {
  it("installs HyperFrames in the image, pinned", () => expect(config).toContain('additionalPackages({ packages: ["hyperframes@0.9.65"] })'));
  it("installs Chrome", () => expect(config).toContain("puppeteer()"));
  it("copies the page and its fonts", () => {
    expect(config).toContain("./public/reel-finish/**");
    expect(config).toContain("./src/fonts/gilroy/**");
    // Slam and Editorial draw in Clash Display (D734).
    expect(config).toContain("./src/fonts/clash-display/**");
  });
  it("keeps HyperFrames out of the app", () => expect({ ...pkg.dependencies, ...pkg.devDependencies }).not.toHaveProperty("hyperframes"));
});
