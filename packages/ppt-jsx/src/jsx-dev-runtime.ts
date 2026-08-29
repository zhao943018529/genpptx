import { Fragment, jsx } from './jsx-runtime.js';
import type { JSXComponent, JSXNode } from './types.js';

export { Fragment };
export type { JSX, JSXChild, JSXNode } from './jsx-runtime.js';

export function jsxDEV(tag: string | symbol | JSXComponent, props: Record<string, unknown> | null): JSXNode {
  return jsx(tag, props);
}
