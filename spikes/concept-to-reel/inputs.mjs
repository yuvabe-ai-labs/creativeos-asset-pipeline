// THROWAWAY SPIKE inputs. The category and concepts are copied from migration 0119 as seeded.
// The product is the Skin example in the design spec §4 (a kojic acid night cream); the two
// marked lines are this spike's own guesses, because the spec gives no value for them.

export const PRODUCT_TYPES = ["Night cream", "Face cream", "Moisturiser", "Serum", "Sunscreen", "Face wash", "Face mask", "Toner"];

export const CATEGORY = {
  name: "Skin",
  // An idea's angle is one answer to each of these, from the product's own answers.
  angle: ["who", "concern", "moment_of_use"],
  // True of every reel in the category, whatever the concept.
  rules: [
    "The steps of using the product appear in the order they really happen: out of the pack, onto the skin, worked in, rinsed off or left on, what is left afterwards.",
    "A product used on the face is shown on a face in at least one beat. It is never shown used on the back of a hand unless that is how it is really used.",
    "A shot shows only what a camera can see. Never a result on the skin that cannot be filmed honestly, and never what the product does inside the skin.",
    "Someone watching with the sound off can tell what kind of product this is: how it comes out of its pack, where it goes, whether it needs water.",
    "A fact about the product (what it is, an ingredient, what it does) is said only in a spoken line, only if it is in the product's details, and in the plain words a person would use to a friend. A shot never acts out or displays a fact as ad copy, and no line states a benefit that is not in the details.",
  ],
  fields: [
    { key: "what_it_is", name: "What it is", kind: "fixed" },
    { key: "product_type", name: "Product type", kind: "fixed" },
    { key: "key_ingredient", name: "Key ingredient", kind: "fixed" },
    { key: "routine_step", name: "Routine step", kind: "fixed" },
    { key: "cant_claim", name: "Can't claim", kind: "fixed" },
    { key: "where_to_buy", name: "Where to buy", kind: "fixed" },
    { key: "concern", name: "Concern", kind: "variable", hint: "Each skin concern it answers" },
    { key: "skin_type", name: "Skin type", kind: "variable", hint: "Each skin type it suits" },
    { key: "moment_of_use", name: "Moment of use", kind: "variable", hint: "When and where it is used, as a scene" },
    { key: "visible_on_camera", name: "Visible on camera", kind: "variable", hint: "What a 2–3 s shot can show" },
    { key: "who", name: "Who", kind: "variable", hint: "Kinds of person within the brand's audience" },
  ],
};

export const PRODUCT = {
  name: "Kojic acid night cream",
  fixed: {
    what_it_is: "2% kojic acid night cream",
    product_type: "Night cream",
    key_ingredient: "Kojic acid 2%",
    routine_step: "Night, the last step, after serum",
    cant_claim: "\"removes\" spots; \"cures\"; \"permanent\"; \"whitening\"; \"fairness\"", // spec gives only "removes"; the rest are guesses
    where_to_buy: "the brand's website", // guess
  },
  variable: {
    concern: ["pigmentation", "dullness", "uneven tone"],
    skin_type: ["oily", "combination"],
    moment_of_use: ["before bed at the mirror", "after a late shift", "travel night"],
    visible_on_camera: ["rich texture", "blends non-greasy", "morning glow"],
    who: ["college student", "working woman", "new mum"],
  },
};
/** Words the product may never use, for the code check. */
export const BANNED = ["removes", "remove", "cure", "cures", "permanent", "whitening", "fairness"];

const b = (label, shot, variables = []) => ({ label, shot, variables });
export const CONCEPTS = [
  { name: "Night routine", idea: "The last step before bed, at the mirror.", productTypes: ["Night cream", "Face cream", "Moisturiser", "Serum"], onScreen: "person", sound: "voice",
    variables: ["moment_of_use", "who", "concern", "visible_on_camera"],
    beats: [b("HOOK", "close-up, the avatar at the mirror with the product", ["moment_of_use", "who"]), b("INTRO", "close crop of the concern on skin", ["concern"]), b("STORY", "product hero on the vanity"), b("STEP", "macro, the scoop and the blend", ["visible_on_camera"]), b("PAYOFF", "face close-up, calm finish"), b("OUTRO", "product and logo lockup")] },
  { name: "Texture close-up", idea: "Macro on the cream, the scoop, the blend.", productTypes: [], onScreen: "hands", sound: "voice",
    variables: ["visible_on_camera"],
    beats: [b("HOOK", "macro, the lid opens"), b("STEP", "scoop on a fingertip", ["visible_on_camera"]), b("BODY", "extreme macro of the texture", ["visible_on_camera"]), b("STEP", "blend on the back of the hand", ["visible_on_camera"]), b("PAYOFF", "skin finish, close", ["visible_on_camera"]), b("OUTRO", "product and logo lockup")] },
  { name: "Mirror talk", idea: "To camera: the concern, the product, the feel.", productTypes: [], onScreen: "person", sound: "voice",
    variables: ["who", "concern", "skin_type", "visible_on_camera"],
    beats: [b("HOOK", "avatar to camera, the concern", ["who", "concern"]), b("INTRO", "close-up of the concern", ["concern", "skin_type"]), b("STORY", "product held to camera"), b("STEP", "applies while talking", ["visible_on_camera"]), b("PAYOFF", "to camera, how it feels", ["visible_on_camera"]), b("OUTRO", "product, logo and where to buy")] },
  { name: "Ingredient spotlight", idea: "The key ingredient named and shown.", productTypes: [], onScreen: "hands", sound: "voice",
    variables: ["concern", "visible_on_camera"],
    beats: [b("HOOK", "ingredient name over a macro", ["concern"]), b("INTRO", "the ingredient shown"), b("STORY", "product hero"), b("STEP", "texture macro", ["visible_on_camera"]), b("BODY", "hand applies", ["visible_on_camera"]), b("OUTRO", "product and logo lockup")] },
  { name: "Morning routine", idea: "Getting ready, the step, out the door.", productTypes: ["Sunscreen", "Moisturiser", "Face wash", "Serum"], onScreen: "person", sound: "voice",
    variables: ["moment_of_use", "who", "concern", "visible_on_camera"],
    beats: [b("HOOK", "getting ready at the mirror", ["moment_of_use", "who"]), b("STEP", "applies", ["concern"]), b("BODY", "the finish in daylight", ["visible_on_camera"]), b("PAYOFF", "heading out the door", ["moment_of_use"]), b("OUTRO", "product and logo lockup")] },
  { name: "Product hero, no voice", idea: "Clean macro shots and a logo lockup.", productTypes: [], onScreen: "hands", sound: "music",
    variables: ["visible_on_camera"],
    beats: [b("HOOK", "macro of the pack"), b("INTRO", "a dollop on the back of a hand", ["visible_on_camera"]), b("STORY", "product centred, clean negative space"), b("STEP", "hand blends it", ["visible_on_camera"]), b("BODY", "extreme macro of the surface", ["visible_on_camera"]), b("PAYOFF", "moisturised skin, close", ["visible_on_camera"]), b("OUTRO", "logo lockup")] },
];
