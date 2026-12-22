import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/hooks/queries/script-generate", () => ({ useCreateScript: () => ({ isPending: false, mutate: vi.fn() }) }));

import { ScriptsLibrary } from "../scripts-library";

const props = { clientId: "c1", clientName: "Acme", clientSlug: "acme", scripts: [], unwritten: [] };
const render = (over: { templates?: boolean; locked?: boolean }) => renderToStaticMarkup(<ScriptsLibrary {...props} {...over} />);

describe("ScriptsLibrary", () => {
  it("shows From a template beside New script when templates are on and scripts aren't locked", () => {
    const html = render({ templates: true });
    expect(html).toContain("From a template");
    expect(html).toContain('href="/clients/acme/scripts/template"');
    // Before New script, in the header and in the empty state.
    expect(html.match(/From a template/g)).toHaveLength(2);
    expect(html.indexOf("From a template")).toBeLessThan(html.indexOf("New script"));
  });

  it("shows From a template while new scripts are locked too (D681), and hides it when no category is on", () => {
    expect(render({ templates: true, locked: true })).toContain('href="/clients/acme/scripts/template"');
    expect(render({ templates: false })).not.toContain("From a template");
    expect(render({})).not.toContain("From a template");
  });
});

describe("ScriptsLibrary, the Reels tab", () => {
  it("offers Scripts and Reels tabs only when a template category is on", () => {
    expect(render({ templates: true }).match(/role="tab"/g)).toHaveLength(2);
    expect(render({})).not.toContain('role="tab"');
  });
});
