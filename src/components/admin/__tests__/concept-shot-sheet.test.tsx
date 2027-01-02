import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { ConceptShotSheet } from "../templates/concept-shot-sheet";
import { CELL_LABELS } from "@/lib/admin/templates-page";
import { emptyBeat } from "@/lib/templates/fields";
import { LIMITS } from "@/lib/templates/schema";
import { nightRoutine } from "@/lib/templates/__tests__/fixtures";
import { findAll, findOne } from "./element-tree";

const beats = nightRoutine.beats.map((b, i) => ({ ...b, at: i === 0 ? 0 : 3 }));
const sheet = (props: Partial<Parameters<typeof ConceptShotSheet>[0]> = {}) =>
  ({ beats, lengthSeconds: 6, onChange: () => {}, ...props });
const labelled = (name: string) => (p: Record<string, unknown>) => p.ariaLabel === name;
const text = (html: string) => html.replace(/<[^>]*>/g, " ");

describe("ConceptShotSheet", () => {
  it("shows a card per shot with its time, label, job and two rows of three", () => {
    const html = renderToStaticMarkup(<ConceptShotSheet {...sheet()} />);
    expect(html).toContain("0:00–0:03");
    expect(html).toContain("0:03–0:06");
    expect(html).toContain("Kept in every reel");
    expect(html).toContain("Filmed again for each product");
    expect(html).toContain("Its job");
    for (const label of Object.values(CELL_LABELS)) expect(html).toContain(label);
    expect(html).toContain("She looks up into the mirror.");
    expect(text(html)).not.toMatch(/Draws on|Kind of shot|field|fixed|variable/i);
    expect(html).toContain("Everything the app read from each shot.");
    expect(html).toContain('aria-label="Remove shot 2"');
  });

  it("marks what the sample showed as replaced", () => {
    const html = renderToStaticMarkup(<ConceptShotSheet {...sheet()} />);
    expect(html).toContain("In the sample (replaced in every reel)");
    expect(html).toContain("Last thing before bed.");
  });

  it("shows what happens in each shot, above the two rows, and says every reel does the same", () => {
    const html = renderToStaticMarkup(<ConceptShotSheet {...sheet()} />);
    expect(html).toContain("What happens");
    expect(html).toContain("She looks up into the mirror and lifts a product to her chin, eyes on her own reflection.");
    expect(html.indexOf("What happens in shot 1")).toBeLessThan(html.indexOf("Kept in every reel"));
    expect(text(html)).toContain("Every reel made from this concept does what “What happens” says with its own product, keeps the first row as written, and films the second row again.");
  });

  it("saves an edit to What happens, cut at 600 characters; an empty one is optional", () => {
    const onChange = vi.fn();
    const tree = ConceptShotSheet(sheet({ onChange }));
    (findOne(tree, labelled("What happens in shot 1")).onCommit as (v: string) => void)("x".repeat(700));
    expect(onChange).toHaveBeenLastCalledWith([{ ...beats[0], happens: "x".repeat(600) }, beats[1]]);
    expect(findOne(ConceptShotSheet(sheet({ beats: [emptyBeat()] })), labelled("What happens in shot 1")).placeholder).toBe("Optional");
  });

  it("editing a cell reports only that cell", () => {
    const onChange = vi.fn();
    const tree = ConceptShotSheet(sheet({ onChange }));
    (findOne(tree, labelled("Camera of shot 1")).onCommit as (v: string) => void)("Low angle");
    expect(onChange).toHaveBeenLastCalledWith([{ ...beats[0], camera: "Low angle" }, beats[1]]);
    (findOne(tree, labelled("Job of shot 2")).onCommit as (v: string) => void)("Show the finish");
    expect(onChange).toHaveBeenLastCalledWith([beats[0], { ...beats[1], job: "Show the finish" }]);
    (findOne(tree, labelled("Sample of shot 2")).onCommit as (v: string) => void)("New line");
    expect(onChange).toHaveBeenLastCalledWith([beats[0], { ...beats[1], sample: "New line" }]);
  });

  it("an empty kept cell says it is needed; an empty filmed-again cell does not", () => {
    const tree = ConceptShotSheet(sheet({ beats: [emptyBeat()] }));
    expect(findOne(tree, labelled("Camera of shot 1")).placeholder).toBe("Needed");
    expect(findOne(tree, labelled("Light of shot 1")).placeholder).toBe("Needed");
    expect(findOne(tree, labelled("Movement of shot 1")).placeholder).toBe("Optional");
    expect(findOne(tree, labelled("Product in frame of shot 1")).placeholder).toBe("Optional");
  });

  it("changes a label from the list", () => {
    const onChange = vi.fn();
    const tree = ConceptShotSheet(sheet({ onChange }));
    const select = findAll(tree, (p) => typeof p.onValueChange === "function" && (p.children as unknown) !== undefined)[0];
    (select.props.onValueChange as (v: string) => void)("STORY");
    expect(onChange).toHaveBeenLastCalledWith([{ ...beats[0], label: "STORY" }, beats[1]]);
  });

  it("adds a beat with no time, and removes one", () => {
    const onChange = vi.fn();
    const tree = ConceptShotSheet(sheet({ onChange }));
    (findOne(tree, (p) => p.label === "Add a beat").onClick as () => void)();
    expect(onChange).toHaveBeenLastCalledWith([...beats, emptyBeat()]);
    (findOne(tree, (p) => p["aria-label"] === "Remove shot 1").onClick as () => void)();
    expect(onChange).toHaveBeenLastCalledWith([beats[1]]);
  });

  it("stops adding at the limit", () => {
    const tree = ConceptShotSheet(sheet({ beats: Array.from({ length: LIMITS.beats }, () => beats[0]) }));
    expect(findOne(tree, (p) => p.label === "Add a beat").disabled).toBe(true);
  });
});
