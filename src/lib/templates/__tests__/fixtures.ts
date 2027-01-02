// Shared by the template tests: the seeded Skin category and one concept (migration 0119, reworked).
import type { ScaffoldField, TemplateCategory, TemplateConcept } from "../schema";

const f = (key: string, name: string, hint: string, changes = false, suggest = false): ScaffoldField => ({ key, name, hint, changes, suggest });

export const skinFields: ScaffoldField[] = [
  f("what_it_is", "What it is", "One line: the product and its strength"),
  f("product_type", "Product type", "One of the category's product types"),
  f("key_ingredient", "Key ingredient", "The actives named on the pack"),
  f("where_to_buy", "Where to buy", "The shop named in the outro"),
  f("concern", "Concern", "Each skin concern it answers", true),
  f("moment_of_use", "Moment of use", "When and where it is used, as a scene", true, true),
  f("visible_on_camera", "Visible on camera", "What a 2–3 s shot can show", false, true),
  f("who", "Who", "Kinds of person within the brand's audience", true, true),
];

export const oneFixed: ScaffoldField = skinFields[0];

export const skinRules: string[] = [
  "Show the steps in the order the product is truly used.",
  "If it goes on the face, show the face.",
  "Only what a camera can see. No claims the picture can't show.",
  "With the sound off, it is still clear what kind of product this is.",
  "Say a product fact only in a spoken line, only if it is in the product's details, and in plain words. Never as ad copy.",
];

export const SKIN_ID = "11111111-1111-4111-8111-111111111111";
export const CONCEPT_ID = "22222222-2222-4222-8222-222222222222";

export const skin: TemplateCategory = {
  id: SKIN_ID, key: "skin", name: "Skin", active: false,
  productTypes: ["Night cream", "Face cream", "Moisturiser", "Serum", "Sunscreen", "Face wash", "Face mask", "Toner"],
  fields: skinFields, rules: skinRules, sort: 0,
};

export const nightRoutine: TemplateConcept = {
  id: CONCEPT_ID, categoryId: SKIN_ID, name: "Night routine", idea: "The last step before bed, at the mirror.",
  cameraStory: "A handheld camera follows one person through the last minute of her day, staying close and never cutting away from her face.",
  feel: "Quiet, warm, unhurried. Soft lamp light and the hush of a bathroom at night.",
  clipUrl: null, source: null,
  productTypes: ["Night cream", "Face cream", "Moisturiser", "Serum"], onScreen: "person", sound: "voice", lengthSeconds: 20,
  beats: [
    {
      label: "HOOK", at: null, job: "Open on the person at the mirror with the product in hand.",
      begins: "She looks up into the mirror.", camera: "Handheld, at eye level.", light: "Warm lamp from the left.",
      framing: "Close-up, face and the jar.", movement: "Slow push in.", product: "The jar held at chin height.",
      happens: "She looks up into the mirror and lifts a product to her chin, eyes on her own reflection.",
      sample: "Last thing before bed.",
    },
    {
      label: "PAYOFF", at: null, job: "Show the calm finish on her skin.",
      begins: "She lowers the jar.", camera: "Handheld, same height.", light: "Same lamp, softer.",
      framing: "Face close-up.", movement: "Hold still.", product: "The jar on the vanity edge.",
      happens: "She lowers a product, touches her cheek once and lets her shoulders drop.",
      sample: "Skin that feels settled.",
    },
  ],
  leftOut: ["the jar's brand name"],
  active: true, sort: 0,
};
