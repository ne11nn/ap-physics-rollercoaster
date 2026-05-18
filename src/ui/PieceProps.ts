import type { PieceInstance } from '../builder/TrackBuilder';
import type { PieceKind } from '../builder/pieces';
import { PIECES } from '../builder/pieces';
import './v2.css';

// Properties panel for the selected piece (a slider per param) plus a list of
// all placed pieces to select among. Param schema and labels come from
// PIECES[kind]. Self-contained DOM, fully styled by v2.css.

const SVG = 'http://www.w3.org/2000/svg';

const PIECE_ICON: Record<string, string> = {
  straight: '<line x1="3" y1="12" x2="21" y2="12"/>',
  slope: '<line x1="4" y1="18" x2="20" y2="6"/>',
  hill: '<path d="M3 18 Q12 3 21 18"/>',
  dip: '<path d="M3 6 Q12 21 21 6"/>',
  curve: '<path d="M5 20 L5 12 Q5 5 12 5 L19 5"/><polyline points="16 2 19 5 16 8"/>',
  loop: '<circle cx="12" cy="12" r="7"/>',
  banked: '<line x1="4" y1="19" x2="20" y2="7"/><line x1="9" y1="20" x2="16" y2="14"/>',
  brake:
    '<rect x="4" y="6" width="16" height="12" rx="1.5"/><line x1="9" y1="6" x2="9" y2="18"/><line x1="14" y1="6" x2="14" y2="18"/>',
  booster:
    '<polyline points="3 7 9 12 3 17"/><polyline points="11 7 17 12 11 17"/>',
  start: '<circle cx="12" cy="12" r="6"/>',
  goal: '<polyline points="5 12 10 17 19 7"/>',
};
function glyph(kind: PieceKind): SVGSVGElement {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', '2');
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('class', 'rc-icon');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = PIECE_ICON[kind] ?? PIECE_ICON['straight']!;
  return el;
}
function trashIcon(): SVGSVGElement {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', '2');
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('class', 'rc-icon');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML =
    '<polyline points="3 6 21 6"/><path d="M8 6V4h8v2"/><path d="M6 6l1 14h10l1-14"/>';
  return el;
}

export interface PiecePropsHooks {
  onSetParam: (index: number, key: string, val: number) => void;
  onSelect: (index: number) => void;
  onDelete: (index: number) => void;
}

export class PieceProps {
  readonly el: HTMLElement;
  private head: HTMLElement;
  private body: HTMLElement;
  private hooks: PiecePropsHooks;

  constructor(hooks: PiecePropsHooks) {
    this.hooks = hooks;

    this.el = document.createElement('aside');
    this.el.className = 'rc-root rc-props rc-panel';
    this.el.setAttribute('aria-label', 'Selected piece properties');

    this.head = document.createElement('div');
    this.head.className = 'rc-props__head';

    this.body = document.createElement('div');
    this.body.className = 'rc-props__body';

    this.el.append(this.head, this.body);
    this.render([], -1);
  }

  // Editable pieces are everything except the start/goal markers. The given
  // index is an index into the full pieces array (matching TrackBuilder).
  render(pieces: readonly PieceInstance[], selected: number): void {
    this.head.replaceChildren();
    this.body.replaceChildren();

    const sel = pieces[selected];
    const editable = sel && sel.kind !== 'start' && sel.kind !== 'goal';

    const eyebrow = document.createElement('div');
    eyebrow.className = 'rc-eyebrow';
    eyebrow.textContent = 'Properties';
    const title = document.createElement('div');
    title.className = 'rc-props__title';

    if (editable && sel) {
      const def = PIECES[sel.kind];
      title.append(glyph(sel.kind));
      const t = document.createElement('span');
      t.textContent = def.label;
      title.append(t);
      this.head.append(eyebrow, title);

      for (const param of def.params) {
        const cur = sel.params[param.key] ?? param.default;
        this.body.append(this.paramRow(selected, param, cur));
      }

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'rc-btn rc-props__delete';
      del.setAttribute('aria-label', `Delete this ${def.label} piece`);
      del.append(trashIcon());
      const dt = document.createElement('span');
      dt.textContent = 'Delete piece';
      del.append(dt);
      del.addEventListener('click', () => this.hooks.onDelete(selected));
      this.body.append(del);
    } else {
      title.textContent = 'No piece selected';
      this.head.append(eyebrow, title);
      const empty = document.createElement('div');
      empty.className = 'rc-empty';
      empty.textContent =
        'Add a piece from the palette, then pick it below to tune its parameters.';
      this.body.append(empty);
    }

    this.body.append(this.placedList(pieces, selected));
  }

  private paramRow(
    pieceIdx: number,
    param: { key: string; label: string; min: number; max: number; step: number; default: number },
    value: number,
  ): HTMLElement {
    const wrap = document.createElement('label');
    wrap.className = 'rc-param';

    const row = document.createElement('div');
    row.className = 'rc-param__row';
    const name = document.createElement('span');
    name.className = 'rc-param__label';
    name.textContent = param.label;
    const val = document.createElement('span');
    val.className = 'rc-param__value';
    const fmt = (n: number): string =>
      Number.isInteger(param.step) && Number.isInteger(n)
        ? String(n)
        : n.toFixed(param.step < 1 ? 1 : 0);
    val.textContent = fmt(value);
    row.append(name, val);

    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'rc-slider';
    slider.min = String(param.min);
    slider.max = String(param.max);
    slider.step = String(param.step);
    slider.value = String(value);
    slider.setAttribute('aria-label', param.label);
    const setFill = (): void => {
      const pct = ((Number(slider.value) - param.min) / (param.max - param.min)) * 100;
      slider.style.setProperty('--rc-fill', `${Math.max(0, Math.min(100, pct))}%`);
    };
    setFill();
    slider.addEventListener('input', () => {
      const v = Number(slider.value);
      val.textContent = fmt(v);
      setFill();
      this.hooks.onSetParam(pieceIdx, param.key, v);
    });

    wrap.append(row, slider);
    return wrap;
  }

  private placedList(
    pieces: readonly PieceInstance[],
    selected: number,
  ): HTMLElement {
    const section = document.createElement('div');

    const heading = document.createElement('div');
    heading.className = 'rc-stack__title';
    const placed = pieces.filter(
      (p) => p.kind !== 'start' && p.kind !== 'goal',
    ).length;
    heading.textContent = `Placed pieces (${placed})`;
    section.append(heading);

    const stack = document.createElement('div');
    stack.className = 'rc-stack';
    stack.setAttribute('role', 'listbox');
    stack.setAttribute('aria-label', 'Placed track pieces');

    let visible = 0;
    pieces.forEach((p, i) => {
      if (p.kind === 'start' || p.kind === 'goal') return;
      visible += 1;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'rc-stack__item';
      item.setAttribute('role', 'option');
      const isSel = i === selected;
      item.setAttribute('aria-current', String(isSel));
      item.setAttribute('aria-selected', String(isSel));

      const idx = document.createElement('span');
      idx.className = 'rc-stack__idx';
      idx.textContent = String(visible);

      const g = document.createElement('span');
      g.className = 'rc-stack__glyph';
      g.append(glyph(p.kind));

      const nm = document.createElement('span');
      nm.className = 'rc-stack__name';
      nm.textContent = PIECES[p.kind].label;

      item.append(idx, g, nm);
      item.addEventListener('click', () => this.hooks.onSelect(i));
      stack.append(item);
    });

    if (visible === 0) {
      const empty = document.createElement('div');
      empty.className = 'rc-empty';
      empty.textContent = 'No pieces yet.';
      section.append(empty);
    } else {
      section.append(stack);
    }
    return section;
  }
}
