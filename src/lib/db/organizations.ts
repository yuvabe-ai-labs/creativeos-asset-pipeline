import "server-only";
import { createServerSupabase } from "@/lib/supabase/server";

export type OrgRow = {
  id: string;
  name: string;
  slug: string;
  monthly_credit_limit: number | null;
  /** Migration 0091 (billing piece 1): managed by Yuvabe, or paying for a plan. */
  billing_mode: "managed" | "plans";
  plan_type: "standard" | "custom";
  created_at: string;
};

export async function getOrgById(id: string): Promise<OrgRow | null> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("organizations")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return (data as OrgRow) ?? null;
}

// "Used this month" for the header's live credits display (and, later, any other
// org-scoped usage UI) — reads the same org_credit_usage view (migration 0019) the admin
// Overview tile will use. 0 (not null) when the org has no transactions yet this month —
// the view simply has no row to return in that case.
export async function getOrgCreditUsage(orgId: string): Promise<number> {
  const supabase = createServerSupabase();
  const { data, error } = await supabase
    .from("org_credit_usage")
    .select("credits_used")
    .eq("org_id", orgId)
    .maybeSingle();
  if (error) throw error;
  return (data as { credits_used: number } | null)?.credits_used ?? 0;
}

// Safely sets/clears the forced-password-change flag on an EXISTING user's app_metadata.
// Never pass a bare `{ must_change_password: value }` object literal to
// auth.admin.updateUserById — it would silently wipe any other app_metadata that user
// already has (e.g. platform_role), the same trap docs/auth-bootstrap.md's own bootstrap
// step avoids by merging via Postgres's `||` operator instead of the admin API directly.
export async function setMustChangePassword(userId: string, value: boolean): Promise<void> {
  const supabase = createServerSupabase();
  const { data: existing, error: getErr } = await supabase.auth.admin.getUserById(userId);
  if (getErr) throw getErr;
  const { error } = await supabase.auth.admin.updateUserById(userId, {
    app_metadata: { ...existing.user.app_metadata, must_change_password: value },
  });
  if (error) throw error;
}

// Verifies the member actually belongs to this org before touching auth state — defense
// in depth against a tampered orgId/userId pair from the client, even though super_admin
// already has broad admin access. Sets must_change_password so the member is forced to
// pick their own password on next login, same as a freshly onboarded owner.
export async function resetMemberPassword(
  orgId: string,
  userId: string,
  newPassword: string,
): Promise<void> {
  const supabase = createServerSupabase();

  const { data: membership, error: memErr } = await supabase
    .from("org_memberships")
    .select("user_id")
    .eq("org_id", orgId)
    .eq("user_id", userId)
    .maybeSingle();
  if (memErr) throw memErr;
  if (!membership) throw new Error("Member not found in this agency.");

  const { error } = await supabase.auth.admin.updateUserById(userId, {
    password: newPassword,
  });
  if (error) throw error;

  await setMustChangePassword(userId, true);
}

export async function updateOrgCreditLimit(
  orgId: string,
  limit: number | null,
): Promise<void> {
  const supabase = createServerSupabase();
  const { error } = await supabase
    .from("organizations")
    .update({ monthly_credit_limit: limit })
    .eq("id", orgId);
  if (error) throw error;
}

export function generateTempPassword(): string {
  // 12 chars, guaranteed a letter + a number — a reasonable default even with no
  // forced-change flow to enforce strength at first login (D84).
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  for (const b of bytes) out += chars[b % chars.length];
  return "Cr" + out + "7";
}
