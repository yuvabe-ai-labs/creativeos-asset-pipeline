import { isValidElement, type ReactElement, type ReactNode } from "react";

// The suite has no DOM (node environment), so a component without hooks is called directly and its
// element tree is searched: a test finds a control by its props and calls the handler it was given.
type Props = Record<string, unknown> & { children?: ReactNode };

// Our own hook-free components that a search should look inside (library components are not opened).
const OPENED = new Set(["ListRowActions", "ConceptShotCard"]);

export function findAll(node: ReactNode, test: (props: Props) => boolean): ReactElement<Props>[] {
  if (Array.isArray(node)) return node.flatMap((n) => findAll(n, test));
  if (!isValidElement<Props>(node)) return [];
  const opened = typeof node.type === "function" && OPENED.has(node.type.name) ? findAll((node.type as (p: Props) => ReactNode)(node.props), test) : [];
  return [...(test(node.props) ? [node] : []), ...opened, ...findAll(node.props.children, test)];
}

export function findOne(node: ReactNode, test: (props: Props) => boolean): Props {
  const found = findAll(node, test);
  if (found.length !== 1) throw new Error(`expected one element, found ${found.length}`);
  return found[0].props;
}

export const byLabel = (label: string) => (p: Props) => p["aria-label"] === label;

/** The text of every string in the tree, joined. */
export function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return isValidElement<Props>(node) ? textOf(node.props.children) : "";
}
