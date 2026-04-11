import type { JSXNode, JSXChild } from './types.js';

function escapeXml(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function renderChild(child: JSXChild): string {
  if (child === null || child === undefined || child === false) return '';
  if (typeof child === 'string') return escapeXml(child);
  if (typeof child === 'number' || typeof child === 'boolean') return String(child);
  return renderString(child);
}

export function renderString(node: JSXNode): string {
  const { tag, props, children } = node;
  if (tag === Symbol.for('Fragment') || (typeof tag === 'symbol')) {
    return children.map(renderChild).join('');
  }
  const attrs = Object.entries(props)
    .filter(([, v]) => v !== undefined && v !== null && v !== false)
    .map(([k, v]) => ` ${k}="${escapeXml(String(v))}"`)
    .join('');
  const inner = children.map(renderChild).join('');
  return inner ? `<${tag}${attrs}>${inner}</${tag}>` : `<${tag}${attrs}/>`;
}

export { jsx, jsxs, Fragment } from './jsx-runtime.js';
export type { JSXNode, JSXChild } from './types.js';
