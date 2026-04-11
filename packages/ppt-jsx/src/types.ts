export interface JSXNode {
  tag: string | symbol;
  props: Record<string, unknown>;
  children: JSXChild[];
}

export type JSXChild = JSXNode | string | number | boolean | null | undefined;

export type JSXElement = JSXNode;
