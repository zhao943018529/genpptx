export type JSXComponent = (props: Record<string, unknown>, context: unknown) => JSXNode;

export interface JSXNode {
  tag: string | symbol | JSXComponent;
  props: Record<string, unknown>;
  children: JSXChild[];
}

export type JSXChild = JSXNode | JSXChild[] | string | number | boolean | null | undefined;

export type JSXElement = JSXNode;
