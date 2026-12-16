// Shared by the template tests: the seeded Skin category and two of its concepts (migration 0119).
import type { ScaffoldField, TemplateCategory, TemplateConcept } from "../schema";

const f = (key: string, name: string, kind: ScaffoldField["kind"], hint: string): ScaffoldField => ({ key, name, hint, kind });

export const skinFields: ScaffoldField[] = [
  f("what_it_is", "What it is", "fixed", "One line: the product and its strength"),
  f("product_type", "Product type", "fixed", "One of the category's product types"),
  f("key_ingredient", "Key ingredient", "fixed", "The actives named on the pack"),
  f("routine_step", "Routine step", "fixed", "Morning or night, and where in the routine"),
  f("cant_claim", "Can't claim", "fixed", "Words and claims to avoid for this product"),
  f("where_to_buy", "Where to buy", "fixed", "The shop named in the outro"),
  f("concern", "Concern", "variable", "Each skin concern it answers"),
  f("skin_type", "Skin type", "variable", "Each skin type it suits"),
  f("moment_of_use", "Moment of use", "variable", "When and where it is used, as a scene"),
  f("visible_on_camera", "Visible on camera", "variable", "What a 2–3 s shot can show"),
  f("who", "Who", "variable", "Kinds of person within the brand's audience"),
];

export const oneFixed: ScaffoldField = skinFields[0];

export const SKIN_ID = "11111111-1111-4111-8111-111111111111";
export const CONCEPT_ID = "22222222-2222-4222-8222-222222222222";

export const skin: TemplateCategory = {
  id: SKIN_ID, key: "skin", name: "Skin", active: false,
  productTypes: ["Night cream", "Face cream", "Moisturiser", "Serum", "Sunscreen", "Face wash", "Face mask", "Toner"],
  fields: skinFields, sort: 0,
};

const beat = (label: TemplateConcept["beats"][number]["label"], shot: string, variables: string[] = []) => ({ label, shot, at: null, variables });

export const nightRoutine: TemplateConcept = {
  id: CONCEPT_ID, categoryId: SKIN_ID, name: "Night routine", idea: "The last step before bed, at the mirror.", clipUrl: null,
  productTypes: ["Night cream", "Face cream", "Moisturiser", "Serum"], onScreen: "person", sound: "voice", lengthSeconds: 20,
  beats: [
    beat("HOOK", "close-up, the avatar at the mirror with the product", ["moment_of_use", "who"]),
    beat("INTRO", "close crop of the concern on skin", ["concern"]),
    beat("STORY", "product hero on the vanity"),
    beat("STEP", "macro, the scoop and the blend", ["visible_on_camera"]),
    beat("PAYOFF", "face close-up, calm finish"),
    beat("OUTRO", "product and logo lockup"),
  ],
  variables: ["moment_of_use", "who", "concern", "visible_on_camera"].map((key) => ({ key, example: "" })),
  active: true, sort: 0,
};

export const productHero: TemplateConcept = {
  ...nightRoutine, id: "33333333-3333-4333-8333-333333333333", name: "Product hero, no voice", idea: "Clean macro shots and a logo lockup.",
  productTypes: [], onScreen: "hands", sound: "music",
  beats: ["HOOK", "INTRO", "STORY", "STEP", "BODY", "PAYOFF", "OUTRO"].map((l) => beat(l as "HOOK", "macro")),
  variables: [{ key: "visible_on_camera", example: "" }], sort: 5,
};
