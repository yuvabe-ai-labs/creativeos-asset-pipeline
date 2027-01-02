// Shared by the reel tests: a six-shot concept, a product with answers, and ideas built from them.
import { skinCategory } from "@/lib/products/__tests__/fixtures";
import type { ClientProduct, ProductDetails } from "@/lib/products/schema";
import type { ConceptBeat, TemplateConcept } from "@/lib/templates/schema";
import type { Reel, ReelIdea, ReelShot, ShotText } from "../schema";
import { DEFAULT_TRANSITIONS } from "@/lib/reels/constants";

export const skin = skinCategory;

const beat = (label: ConceptBeat["label"], n: number): ConceptBeat => ({
  label, at: null, job: `Job ${n}`, happens: `Happens ${n}`, sample: `Sample ${n}`, begins: `Begins ${n}`, camera: `Camera ${n}`, light: `Light ${n}`,
  framing: `Framing ${n}`, movement: `Movement ${n}`, product: `Product ${n}`,
});

export const night: TemplateConcept = {
  id: "a", categoryId: skin.id, name: "Night routine", idea: "The last step before bed.", cameraStory: "Handheld, close.",
  feel: "Quiet and warm.", clipUrl: null, source: null, productTypes: ["night cream"], onScreen: "person", sound: "voice",
  lengthSeconds: 20, leftOut: [], active: true, sort: 0,
  beats: [beat("HOOK", 1), beat("INTRO", 2), beat("STEP", 3), beat("STEP", 4), beat("PAYOFF", 5), beat("OUTRO", 6)],
};

const answers = (n: number, word: string) =>
  ({ values: Array.from({ length: n }, (_, i) => ({ value: `${word} ${i + 1}`, source: "you" as const })), removed: [] });

/** A product's details with that many answers for each angle detail. */
export function details(counts: { who: number; concern: number; moment: number }): ProductDetails {
  return {
    fixed: { what_it_is: { value: "A night cream", source: "you", found: "" } },
    variable: { who: answers(counts.who, "Who"), concern: answers(counts.concern, "Concern"), moment_of_use: answers(counts.moment, "Moment") },
    own: { name: false, productType: false },
    maySay: { values: [{ value: "Dermatologist tested", source: "page" }], removed: [] },
  };
}

export const product: ClientProduct = {
  id: "33333333-3333-4333-8333-333333333333", clientId: "44444444-4444-4444-8444-444444444444", categoryId: skin.id,
  name: "Calm Night Cream", productType: "Night cream", pictures: [{ url: "https://x/p1.jpg" }, { url: "https://x/p2.jpg" }],
  details: details({ who: 2, concern: 2, moment: 2 }), page: null,
};

export function idea(id: string, over: Partial<ReelIdea> = {}): ReelIdea {
  return {
    id, title: `Idea ${id}`, premise: "", place: "Bathroom mirror", story: null, breaks: null,
    angle: [{ key: "concern", name: "Concern", value: "Concern 1" }, { key: "moment_of_use", name: "Moment of use", value: "Moment 1" },
      { key: "who", name: "Who", value: "Who 1" }],
    shots: night.beats.map((b, i) => ({ label: b.label, job: b.job, begins: b.begins, camera: b.camera, light: b.light,
      happens: `Happens ${i + 1}`, framing: `Idea framing ${i + 1}`, movement: `Idea movement ${i + 1}`, product: `Idea product ${i + 1}` })),
    ...over,
  };
}

export const i1 = idea("i1");
export const i2 = idea("i2");
export const i3 = idea("i3");
export const i4 = idea("i4");

export function shot(n: number, over: Partial<ReelShot> = {}, text: Partial<ShotText> = {}): ReelShot {
  return {
    id: `shot-${n}`, position: n - 1,
    text: { ...i1.shots[n - 1], seconds: 3, sound: "Soft room tone", line: `Line ${n}`, speaker: "Her", ...text },
    sketch: { status: "none", url: null, error: null }, ...over,
  };
}

export function reel(over: Partial<Reel> = {}): Reel {
  return {
    id: "55555555-5555-4555-8555-555555555555", clientId: product.clientId, batchId: "66666666-6666-4666-8666-666666666666",
    productId: product.id, productName: product.name, conceptName: night.name, onScreen: "person", sound: "voice",
    title: i1.title, angle: i1.angle, place: i1.place, story: null, premise: "", status: "ready", error: null, credits: 0, pictureCount: product.pictures.length,
    clips: [], pictures: product.pictures.map((p) => p.url), person: null, conceptClipUrl: null, finishSettings: { captionStyle: "highlight", transitions: DEFAULT_TRANSITIONS, endCard: "over", useName: false },
    endWords: null, brand: { name: "DermDoc", hasLogo: true },
    shots: [1, 2, 3, 4, 5, 6].map((n) => shot(n)), ...over,
  };
}
