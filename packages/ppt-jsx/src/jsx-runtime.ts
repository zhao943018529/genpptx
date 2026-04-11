import type { JSXNode, JSXChild } from './types.js';

export const Fragment = Symbol('Fragment');

function createNode(tag: string | symbol, props: Record<string, unknown>, children: JSXChild[]): JSXNode {
  return { tag, props, children };
}

export function jsx(tag: string | symbol, props: Record<string, unknown>): JSXNode {
  const { children, ...rest } = props as { children?: JSXChild | JSXChild[] } & Record<string, unknown>;
  const childArray = children === undefined ? [] : Array.isArray(children) ? children : [children];
  return createNode(tag, rest, childArray as JSXChild[]);
}

export function jsxs(tag: string | symbol, props: Record<string, unknown>): JSXNode {
  return jsx(tag, props);
}

export type { JSXNode, JSXChild };

export namespace JSX {
  export type Element = JSXNode;
  export interface IntrinsicElements {
    [elemName: string]: Record<string, unknown>;
  }
}

