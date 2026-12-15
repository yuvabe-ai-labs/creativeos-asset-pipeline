import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ThreadMessage } from "@/lib/journey/thread/schema";
import { ThreadMessageItem } from "../thread-message";

const message = (over: Partial<ThreadMessage> = {}): ThreadMessage => ({
  id: "m1", role: "user", content: "make it dynamic", card: null, attachments: [], suggestions: [], createdAt: "", ...over,
});

describe("a person's message in the thread", () => {
  it("shows the node it was sent with, above the words (D647)", () => {
    const out = renderToStaticMarkup(
      <ThreadMessageItem message={message({ card: { kind: "pointed", open: false, nodes: [{ id: "n1", handle: "MSHOT-8CD5", label: "multishot 1" }] } })} />,
    );
    expect(out).toContain('aria-label="Sent with the selected nodes"');
    expect(out).toContain("MSHOT-8CD5");
    expect(out.indexOf("multishot 1")).toBeLessThan(out.indexOf("make it dynamic"));
  });

  it("shows only the words when it was sent about no node", () => {
    expect(renderToStaticMarkup(<ThreadMessageItem message={message()} />)).not.toContain("Sent with");
  });
});
