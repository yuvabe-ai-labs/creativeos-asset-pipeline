import { describe, it, expect, vi } from "vitest";
import type { ReactElement, ReactNode } from "react";
import { AlertDialogAction, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";

// Open the dialog without a DOM: the component's one useState is "open" (as generate-all-dialog.test).
vi.mock("react", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react")>()),
  useState: (initial: unknown) => [typeof initial === "boolean" ? true : initial, vi.fn()],
}));

import { ClearChatButton } from "../clear-chat-button";

type Props = { disabled?: boolean; children?: ReactNode; render?: ReactNode; onClick?: () => void; "aria-label"?: string };
function find(node: ReactNode, type: unknown, out: ReactElement<Props>[] = []): ReactElement<Props>[] {
  if (Array.isArray(node)) node.forEach((n) => find(n, type, out));
  else if (node && typeof node === "object" && "props" in node) {
    const el = node as ReactElement<Props>;
    if (el.type === type) out.push(el);
    find(el.props.children, type, out);
    find(el.props.render, type, out);
  }
  return out;
}
const text = (node: ReactNode): string =>
  Array.isArray(node) ? node.map(text).join("") : typeof node === "string" ? node : node && typeof node === "object" && "props" in node ? text((node as ReactElement<Props>).props.children) : "";

const tree = (disabled: boolean, onConfirm = vi.fn()) => ClearChatButton({ disabled, onConfirm });

// D609: the confirm says what clearing costs before anything is cleared.
describe("ClearChatButton", () => {
  it("says what clearing loses, in the confirm", () => {
    const t = tree(false);
    expect(text(find(t, AlertDialogTitle)[0])).toBe("Clear this canvas's copilot chat?");
    expect(text(find(t, AlertDialogDescription)[0])).toBe(
      "It's cleared for everyone on this canvas, and Undo on earlier changes goes with it. Changes already on the canvas stay.",
    );
    expect(text(find(t, AlertDialogAction)[0])).toBe("Clear chat");
  });

  it("is a labelled control that can be disabled", () => {
    const trigger = find(tree(true), Button).find((b) => b.props["aria-label"] === "Clear chat")!;
    expect(trigger.props.disabled).toBe(true);
    expect(find(tree(false), Button).find((b) => b.props["aria-label"] === "Clear chat")!.props.disabled).toBe(false);
  });

  it("clears only when the confirm is pressed", () => {
    const onConfirm = vi.fn();
    const t = tree(false, onConfirm);
    expect(onConfirm).not.toHaveBeenCalled();
    find(t, AlertDialogAction)[0].props.onClick!();
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });
});
