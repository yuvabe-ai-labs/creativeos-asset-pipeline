"use client";

import { createContext, useContext } from "react";

// Whose usage the Usage dashboard shows: null for the signed-in owner's own agency (/billing), an
// agency id when Admin opens it on that agency's page. Every read under the dashboard follows it.
const UsageScope = createContext<string | null>(null);

export const UsageScopeProvider = UsageScope.Provider;

export function useUsageScope(): string | null {
  return useContext(UsageScope);
}
