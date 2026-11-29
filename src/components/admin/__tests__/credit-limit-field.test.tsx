// src/components/admin/__tests__/credit-limit-field.test.tsx
import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { CreditLimitField } from "../credit-limit-field";

describe("CreditLimitField (Add an agency)", () => {
  it("is one field, empty for unlimited", () => {
    const html = renderToStaticMarkup(<CreditLimitField />);
    expect(html).toContain("Monthly credit limit");
    expect(html).toContain('placeholder="Unlimited"');
    expect(html).toMatch(/<input[^>]*name="creditLimit"[^>]*>/);
    expect(html).not.toContain("Set limit");
  });
});
