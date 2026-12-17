import type { AvatarViewId, PersonType } from "./schema";

// Deliberately narrower than LOGO_EXTENSIONS: a face reference is a photo, never svg.
export const AVATAR_IMAGE_EXTENSIONS = new Set(["png", "jpg", "jpeg", "webp"]);
// The sign route rejects any other content type; AVATAR_IMAGE_ACCEPT is derived from the same
// set so the two cannot drift.
export const AVATAR_IMAGE_CONTENT_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);
export const AVATAR_IMAGE_ACCEPT = [...AVATAR_IMAGE_CONTENT_TYPES].join(",");
export const AVATAR_IMAGE_MAX_BYTES = 15 * 1024 * 1024;
export const AVATAR_IMAGE_MAX_LABEL = "15 MB";

// Falls back for a file whose browser-reported `type` is empty (some OSes don't set one for
// .jpg). Keys are lowercased extensions, without the dot.
export const AVATAR_IMAGE_EXTENSION_CONTENT_TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
};

export const AVATAR_NAME_MAX = 60;
export const AVATAR_STORY_MAX = 1000;

export const PERSON_TYPE_LABELS: Record<PersonType, string> = {
  generic: "Generic",
  specific: "Specific",
};

export const LIKENESS_CONSENT_STATEMENT = "I have this person's permission to use their likeness";

// Consent is bound to the photo the operator saw (D289 amended): a stale tab, a second
// operator, or a front replacement racing the request must never attach the confirmation to a
// different photo. Shared by planAvatarUpdate (the 400 when the request's frontUrl no longer
// matches), the PATCH route (the 409 when the DB write's own precondition catches a race the
// read-then-write window left open), and the Studio (matching the thrown message to know when
// to reload rather than merely toast).
export const LIKENESS_CONSENT_CHANGED_ERROR = "The front image changed. Confirm the permission again.";

// Completes the sentence "Still needed: …".
// D295 — the profile sheet and the voice are deliberately absent. A sheet is made by editing
// the front image, and Seedance refuses an edited image as a reference, so a sheet can never be
// a production input: it is a reference document for people, and requiring one held back
// avatars that were ready to use. The Studio card still shows its state, as information.
export const READINESS_GAP_LABELS = {
  name: "a name",
  front: "a front image",
  consent: "permission to use this person's likeness",
} as const;

// ── Generation (plan 2) ───────────────────────────────────────────────────────

// Fixed, never operator-selectable: a front image is a portrait, a sheet is a wide strip.
export const AVATAR_FRONT_ASPECT = "3:4";
export const AVATAR_SHEET_ASPECT = "16:9";

// D340 — the four views, in the order they are shown, sent as references and commented on
// (spec 4). Each is a 3:4 portrait-shaped image, head to toe.
export const AVATAR_VIEWS = ["front", "left", "right", "back"] as const satisfies readonly AvatarViewId[];
export const AVATAR_VIEW_LABELS: Record<AvatarViewId, string> = {
  front: "Front", left: "Left", right: "Right", back: "Back",
};
export const AVATAR_VIEW_ASPECT = "3:4";

// D340 — the dry run (parent spec §11.1): asked for a left and a right profile together, the
// model returned two views facing the same way. Naming the edge of the frame the nose points
// to fixed it, so every view states its direction.
export const AVATAR_VIEW_DIRECTIONS: Record<AvatarViewId, string> = {
  front: "Front view: facing the camera straight on.",
  left: "Left profile: turned 90 degrees so the nose points to the LEFT edge of the image; only one side of the face is visible.",
  right: "Right profile: turned 90 degrees so the nose points to the RIGHT edge of the image; only one side of the face is visible.",
  back: "Back view: facing directly away from the camera; the face is not visible.",
};

// Two, not four: enough to compare, and half the credits on a first try (operator, 2026-10-01).
export const AVATAR_BATCH_DEFAULT = 4;
export const AVATAR_BATCH_MAX = 8;
export const AVATAR_DESCRIPTION_MAX = 1500;
// D650 — the Profile sheet step's optional direction for the four views.
export const AVATAR_SHEET_GUIDANCE_MAX = 1500;

export const AVATAR_STYLES = [
  { id: "photoreal", label: "Photoreal", phrase: "Photorealistic, natural skin texture, shot on a full-frame camera." },
  { id: "illustrated", label: "Illustrated", phrase: "Clean editorial illustration, consistent line weight, flat considered colour." },
  { id: "3d", label: "3D", phrase: "Stylised 3D character render, soft global illumination, subsurface skin." },
] as const;
export type AvatarStyleId = (typeof AVATAR_STYLES)[number]["id"];

// Optional quick chips. Each adds one plain phrase to the prompt; nothing is stored separately.
export const AVATAR_ATTRIBUTES = {
  gender: ["Female", "Male", "Non-binary"],
  age: ["18–24", "25–34", "35–44", "45–54", "55+"],
  ethnicity: [
    "South Asian", "East Asian", "Southeast Asian", "Black", "Middle Eastern",
    "Latino", "White", "Mixed",
  ],
} as const;
export type AvatarAttributes = Partial<Record<keyof typeof AVATAR_ATTRIBUTES, string>>;

// Labels for the attribute selects, and the sentinel value for "no preference" — moved here
// from avatar-describe-panel.tsx (plan 2 review) since they describe AVATAR_ATTRIBUTES itself,
// not the panel's layout.
export const ATTRIBUTE_LABELS: Record<keyof typeof AVATAR_ATTRIBUTES, string> = {
  gender: "Gender", age: "Age", ethnicity: "Ethnicity",
};
export const ANY = "any";

// Appended to every front prompt. These are the conditions that make a usable face reference,
// so the operator cannot write them away.
// "Waist-up" alone lost to a description naming trousers or shoes: the model drew the whole body
// from above to show the feet. The crop and the camera height are stated outright, so the lower
// garments reach the four views through the description (D462) and never reframe the front.
export const AVATAR_FRAMING_CLAUSE =
  "One person only, facing the camera, waist-up: cropped at the waist even when trousers or shoes " +
  "are described, camera at eye level. Neutral relaxed expression, even soft light, " +
  "plain light-grey seamless background, no text, no logos, no props in hand.";

// D297 — which video models an avatar can be used with, by the kind of face it has (spec §8).
// Names only: the per-model detail (how the face goes in, voice, longest clip) stays in the spec.
// Veo is left off a real person because Google may refuse a real face by region, and a
// names-only list cannot say "maybe".
export const AVATAR_WORKS_WITH = {
  seedream: ["Seedance", "Gemini Omni", "Kling", "Veo"],
  generated: ["Gemini Omni", "Kling", "Veo"],
  real: ["Gemini Omni", "Kling"],
} as const;

// The only image model whose faces Seedance accepts as a reference (spec §8, D290). Named
// once: if the live model list shows a different id (spec §10, question 3), change it here.
export const SEEDANCE_FACE_MODEL_ID = "seedream:seedream-5-0-lite";

// A generated avatar runs on Seedance, so the default is the model Seedance will take.
export const AVATAR_DEFAULT_FRONT_MODEL_ID = SEEDANCE_FACE_MODEL_ID;
// The profile sheet defaults to Nano Banana 2.1 (D425), whichever face it starts with.
export const AVATAR_DEFAULT_SHEET_MODEL_ID = "gemini:gemini-nano-banana-2.1";

// A stored upload name as buildStoredName produces it: slug, "__", timestamp, extension. Used as
// an allow-list by the upload finalize route, so a crafted name ("..", a backslash, "%2e") can
// never resolve to another avatar's object.
export const AVATAR_STORED_NAME_RE = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

// D294 — the voice preview: a short Gemini Omni clip of the front image speaking one line,
// re-voiced with the avatar's named voice. Fixed settings, so its cost is known before the click:
// 720p is Omni's native tier, and 9:16 is the closer of Omni's two ratios to a 3:4 front image.
export const AVATAR_VOICE_PREVIEW_SLOT = "voice-preview";
export const AVATAR_VOICE_PREVIEW_SECONDS = 6;
export const AVATAR_VOICE_PREVIEW_RESOLUTION = "720p";
export const AVATAR_VOICE_PREVIEW_ASPECT = "9:16";
// About what can be said, unhurried, in the preview's six seconds.
export const AVATAR_VOICE_PREVIEW_LINE_MAX = 120;
// Longer than the task can run (5 minutes, one attempt). A preview still "running" past this
// lost its task or its webhook: it is failed and refunded the next time the Studio reads it.
export const AVATAR_VOICE_PREVIEW_TIMEOUT_MS = 15 * 60 * 1000;

// D296 — a native preview is a Seedance clip whose own invented voice becomes the avatar's
// reference audio. 480p is Seedance's draft tier: the deliverable here is the voice, which no
// resolution improves, and the picture only has to be good enough to judge the pairing.
export const AVATAR_VOICE_SAMPLE_SECONDS = 5;
export const AVATAR_VOICE_SAMPLE_RESOLUTION = "480p";

// reference_audio limits (Seedance 2.5): wav/mp3, each clip 2–30s. Moved here when the UGC bench,
// which first used them, was removed (brand-neutral spec §3.7).
export const VOICE_MIN_SECONDS = 2;
export const VOICE_MAX_SECONDS = 30;
