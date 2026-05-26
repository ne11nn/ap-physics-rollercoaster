import { describe, it, expect } from 'vitest';
import { tex, renderMixed } from '../../src/ui/tex';

describe('tex', () => {
  it('renders a simple expression to KaTeX HTML', () => {
    const html = tex('h_{min}=2.5\\rho');
    expect(html).toContain('katex');
    expect(html).toContain('<span');
  });
  it('does not throw on malformed input (throwOnError off)', () => {
    expect(() => tex('\\frac{')).not.toThrow();
  });
});

describe('renderMixed', () => {
  it('leaves plain prose untouched (escaped) and renders $…$ as math', () => {
    const html = renderMixed('The result is $v^2=g\\rho$ exactly.');
    expect(html).toContain('The result is ');
    expect(html).toContain('katex');
    expect(html).toContain(' exactly.');
  });
  it('escapes HTML in the prose segments', () => {
    const html = renderMixed('a < b & c');
    expect(html).toContain('&lt;');
    expect(html).toContain('&amp;');
  });
});
