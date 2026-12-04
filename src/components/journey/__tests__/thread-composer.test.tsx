import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ComponentProps } from "react";
import type { ThreadAttachments } from "@/hooks/use-thread-attachments";
import { ThreadComposer } from "../thread-composer";

const attachments: ThreadAttachments = {
  items: [], add: vi.fn(), remove: vi.fn(), clear: vi.fn(), restore: vi.fn(), busy: false, ready: [],
};
const html = (over: Partial<ComponentProps<typeof ThreadComposer>> = {}) =>
  renderToStaticMarkup(
    <ThreadComposer busy={false} placeholder="Ask…" accept=".png" maxChars={100} text="" onTextChange={vi.fn()} attachments={attachments} onSend={vi.fn()} {...over} />,
  );

describe("the thread's message box", () => {
  it("shows what the message is about inside the box, above the text", () => {
    const out = html({ context: <span data-chip>Shot 3</span> });
    const group = out.slice(out.indexOf('data-slot="input-group"'));
    expect(group).toMatch(/data-align="block-start"[^>]*>[\s\S]*<span data-chip="true">Shot 3<\/span>[\s\S]*<textarea/);
  });

  it("has no context row without one", () => {
    expect(html()).not.toContain('data-align="block-start"');
  });

  it("sends with no text when something else is ready to go", () => {
    // ` disabled=""`, not the `disabled:` in the button's classes.
    const send = (out: string) => out.match(/<button[^>]*aria-label="Send"[^>]*>/)![0];
    expect(send(html())).toContain(' disabled=""');
    expect(send(html({ extraReady: true }))).not.toContain(' disabled=""');
  });
});
