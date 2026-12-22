import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { ACTIONS, isAction } from "@/lib/permissions/model";

// D539/D542: the second argument is a guard — { need, on } or { custom: "<reason>" }.
const GUARD_RE = /withAction\(\s*"[^"]+"\s*,\s*\{\s*(need:\s*"([a-z_.]+)"|custom:\s*")/;
const LOCK_ACTIONS = ["getCanvasLockAction", "acquireCanvasLockAction", "heartbeatCanvasLockAction", "releaseCanvasLockAction"];

// Enumerates every exported `*Action` function across src/lib/actions/*.ts and asserts
// each is either wrapped in withAction(...) or explicitly allowlisted below with a
// stated reason. This is the test that makes D101 an enforced invariant instead of a
// convention someone has to remember — it fails the moment a new mutating action ships
// unwrapped, which is exactly the class of bug (createClientAction, Stage 4 review
// round 2) that a green test suite full of unit tests didn't catch.
const ACTIONS_DIR = join(__dirname);

// Functions deliberately NOT gated, with the reason — extend this list only with a
// one-line justification, the same way canvas-lock.ts's own file comment explains it.
const ALLOWLIST: Record<string, string> = {
  getCanvasLockAction: "read, not a write",
  acquireCanvasLockAction: "per-editor-session bookkeeping, not tenant data (D101 amendment)",
  heartbeatCanvasLockAction: "per-editor-session bookkeeping, not tenant data (D101 amendment)",
  releaseCanvasLockAction: "per-editor-session bookkeeping, not tenant data (D101 amendment)",
  loginAction: "runs before any session/impersonation state exists",
  acceptInviteAction: "runs before any account exists; the invite token is the capability (spec 6.3)",
  logoutAction: "runs after signOut(); also directly calls endImpersonation() itself",
  requestPasswordResetAction: "runs signed out, like loginAction; throttled per email and address (D598)",
  resetPasswordAction: "runs signed out; the reset link's one-time token is the capability, and it calls endImpersonation() itself (D598)",
  enterImpersonationAction: "impersonation session-control, not tenant data",
  enterElevatedModeAction: "impersonation session-control, not tenant data",
  exitImpersonationAction: "impersonation session-control, not tenant data",
  changePasswordAction:
    "operator's own auth credential, not tenant data — same self/session-scoped " +
    "category as loginAction/logoutAction. Also unreachable while impersonating: " +
    "proxy.ts forces every route except /account/password to redirect there whenever " +
    "must_change_password is set, before any impersonation-related routing can happen.",
  createAgencyAction:
    "admin.ts: /admin platform-administration (requireSuperAdmin()-gated), not " +
    "acting-as-an-org (D85 draws this line explicitly). No target org exists yet. " +
    "Tried gating this in review round 2 and reverted: withAction() has no way to know " +
    "this action's target org differs from whatever org is currently impersonated, so " +
    "gating it both spuriously blocks unrelated /admin work and misattributes the " +
    "audit-log's target_org_id to the wrong org.",
  resendOwnerInviteAction:
    "admin.ts: same D85 platform-administration category and same revert rationale as createAgencyAction — orgId is an explicit caller-supplied parameter.",
  inviteOwnerAction:
    "admin.ts: same D85 platform-administration category and same revert rationale as createAgencyAction — orgId is an explicit caller-supplied parameter.",
  updateOrgCreditLimitAction:
    "admin.ts: same D85 platform-administration category and same revert rationale as " +
    "createAgencyAction — orgId is an explicit caller-supplied parameter, never correlated " +
    "with the impersonation session's target org.",
  resetMemberPasswordAction:
    "admin.ts: same D85 platform-administration category and same revert rationale as " +
    "createAgencyAction — orgId is an explicit caller-supplied parameter, never correlated " +
    "with the impersonation session's target org.",
  setBillingModeAction:
    "billing-admin.ts: the agency page's Billing tab, the same D85 platform-administration category as " +
    "admin.ts (requireSuperAdmin()-gated); orgId is an explicit caller-supplied parameter.",
  grantCreditsAction:
    "billing-admin.ts: the agency page's Billing tab, the same D85 platform-administration category as " +
    "admin.ts (requireSuperAdmin()-gated); orgId is an explicit caller-supplied parameter.",
  takeBackCreditsAction:
    "billing-admin.ts: the agency page's Billing tab, the same D85 platform-administration category as " +
    "admin.ts (requireSuperAdmin()-gated); orgId is an explicit caller-supplied parameter.",
  saveBillingSettingsAction:
    "billing-catalog.ts: Admin's Plans and prices, the same D85 platform-administration category as " +
    "admin.ts (requireSuperAdmin()-gated); it changes the catalog, not any agency's data.",
  saveOfferAction:
    "billing-catalog.ts: Admin's Plans and prices, the same D85 platform-administration category as " +
    "admin.ts (requireSuperAdmin()-gated); it changes the catalog, not any agency's data.",
  setOfferShownAction:
    "billing-catalog.ts: Admin's Plans and prices, the same D85 platform-administration category as " +
    "admin.ts (requireSuperAdmin()-gated); it changes the catalog, not any agency's data.",
  addTemplateCategoryAction:
    "templates.ts: Admin's Templates, the same D85 platform-administration category as " +
    "admin.ts (requireSuperAdmin()-gated); it changes the platform's templates, not any agency's data.",
  saveTemplateCategoryAction:
    "templates.ts: Admin's Templates, the same D85 platform-administration category as " +
    "admin.ts (requireSuperAdmin()-gated); it changes the platform's templates, not any agency's data.",
  saveTemplateConceptAction:
    "templates.ts: Admin's Templates, the same D85 platform-administration category as " +
    "admin.ts (requireSuperAdmin()-gated); it changes the platform's templates, not any agency's data.",
  setGrantEndAction:
    "billing-admin.ts: the agency page's Billing tab, the same D85 platform-administration category as " +
    "admin.ts (requireSuperAdmin()-gated); orgId is an explicit caller-supplied parameter.",
  updateAiModelAction:
    "ai-models.ts: /admin platform-administration (requireSuperAdmin()-gated); the catalog is platform-wide, not an org's data (D85, D569).",
  addAiModelPriceAction:
    "ai-models.ts: /admin platform-administration (requireSuperAdmin()-gated); the catalog is platform-wide, not an org's data (D85, D569).",
  cancelAiModelPriceAction:
    "ai-models.ts: /admin platform-administration (requireSuperAdmin()-gated); the catalog is platform-wide, not an org's data (D85, D569).",
  replaceAiModelPriceAction:
    "ai-models.ts: /admin platform-administration (requireSuperAdmin()-gated); the catalog is platform-wide, not an org's data (D85, D569).",
  reorderAiModelsAction:
    "ai-models.ts: /admin platform-administration (requireSuperAdmin()-gated); the catalog is platform-wide, not an org's data (D85, D569).",
  undoAiModelPriceAction:
    "ai-models.ts: /admin platform-administration (requireSuperAdmin()-gated); the catalog is platform-wide, not an org's data (D85, D569).",
  addCreditSettingsAction:
    "credit-settings.ts: /admin platform-administration (requireSuperAdmin()-gated); the credit settings are platform-wide, not an org's data (D85, D569, D571).",
  cancelCreditSettingsAction:
    "credit-settings.ts: /admin platform-administration (requireSuperAdmin()-gated); the credit settings are platform-wide, not an org's data (D85, D569, D571).",
  undoCreditSettingsAction:
    "credit-settings.ts: /admin platform-administration (requireSuperAdmin()-gated); the credit settings are platform-wide, not an org's data (D85, D569, D571).",
  replaceCreditSettingsAction:
    "credit-settings.ts: /admin platform-administration (requireSuperAdmin()-gated); the credit settings are platform-wide, not an org's data (D85, D569, D571).",
};

function findActionFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") && e.name !== "with-action.ts")
    .map((e) => join(dir, e.name));
}

function extractExportedActionFunctions(source: string): { name: string; body: string }[] {
  const re = /export async function (\w*Action\w*|startKBBuildJob|markStuckJobFailed)\s*\(/g;
  const matches: { name: string; index: number }[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(source))) {
    matches.push({ name: match[1], index: match.index });
  }
  // Bound each function's body slice at the START OF THE NEXT exported action match
  // (or EOF) — not a fixed-size window. A fixed window (e.g. a flat 2000 chars) lets a
  // `withAction(` call belonging to the NEXT function in the same file bleed into this
  // function's slice when two actions sit close together, producing a false pass for a
  // function that is genuinely unwrapped. Verified against this file's own
  // canvases.ts (createCanvasAction/renameCanvasAction/deleteCanvasAction sit within a
  // few hundred chars of each other — well inside a 2000-char window).
  return matches.map(({ name, index }, i) => {
    const end = i + 1 < matches.length ? matches[i + 1].index : source.length;
    return { name, body: source.slice(index, end) };
  });
}

describe("every mutating server action is gated by withAction() or explicitly allowlisted", () => {
  const files = findActionFiles(ACTIONS_DIR);
  expect(files.length).toBeGreaterThan(0); // sanity: the glob itself didn't silently match nothing

  for (const file of files) {
    const source = readFileSync(file, "utf8");
    const actions = extractExportedActionFunctions(source);

    for (const { name, body } of actions) {
      it(`${name} (${file.split(/[\\/]/).pop()}) is wrapped in withAction() or allowlisted`, () => {
        const isWrapped = body.includes("withAction(");
        const isAllowlisted = name in ALLOWLIST;
        expect(
          isWrapped || isAllowlisted,
          `${name} is neither wrapped in withAction() nor in the ALLOWLIST — ` +
            `either wrap it, or add it to ALLOWLIST with a one-line reason.`,
        ).toBe(true);
      });

      if (!(name in ALLOWLIST)) {
        it(`${name} (${file.split(/[\\/]/).pop()}) declares a permission guard`, () => {
          const match = GUARD_RE.exec(body);
          expect(match, `${name} must pass { need, on } or { custom } as withAction's second argument`).not.toBeNull();
          if (match && match[2]) expect(isAction(match[2]), `"${match[2]}" is one of the ten actions`).toBe(true);
        });
      }
    }
  }
});

describe("canvas lock actions check permission themselves", () => {
  const source = readFileSync(join(ACTIONS_DIR, "canvas-lock.ts"), "utf8");
  const actions = extractExportedActionFunctions(source);
  for (const name of LOCK_ACTIONS) {
    it(`${name} calls checkActionAccess(`, () => {
      const action = actions.find((a) => a.name === name);
      expect(action, `${name} not found`).toBeDefined();
      expect(action!.body).toContain("checkActionAccess(");
    });
  }
});

function collect(dir: string, suffix: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return collect(p, suffix);
    return name.endsWith(suffix) && !name.endsWith(".test.ts") ? [p] : [];
  });
}

it("every action is checked by a route, an action or a page", () => {
  const sources = [
    ...collect("src/app/api", "route.ts"),
    ...collect("src/lib/actions", ".ts"),
    ...collect("src/app/clients", "page.tsx"),
    // view_credits decides whether /api/me and the first render carry credit figures at all.
    "src/lib/me/payload.ts",
  ].map((f) => readFileSync(f, "utf8"));
  const pattern = new RegExp(`"(${ACTIONS.join("|")})"`, "g");
  const used = new Set(sources.flatMap((s) => [...s.matchAll(pattern)].map((m) => m[1])));
  const missing = ACTIONS.filter((a) => !used.has(a));
  expect(missing).toEqual([]);
});
