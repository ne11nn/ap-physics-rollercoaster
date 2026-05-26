// Keyboard control for native editing. All actions funnel through hooks so
// app.ts owns state; this module maps keys → intents and renders a small
// dismissible cheatsheet chip.
export interface ShortcutHooks {
  addPaletteIndex: (i: number) => void; // 1–9
  deleteSelected: () => void;
  nudge: (axis: 'primary' | 'secondary', dir: -1 | 1) => void;
  undo: () => void;
  deselect: () => void;
  testRide: () => void;
  recenter: () => void;
  cycleCamera: () => void;
}

export class Shortcuts {
  readonly chip: HTMLElement;
  constructor(private hooks: ShortcutHooks) {
    addEventListener('keydown', this.onKey);
    this.chip = document.createElement('div');
    this.chip.className = 'rc-root rc-shortcuts';
    // Divider-rule layout: each shortcut is its own slot, separated by hairline
    // rules, with uniform-width keycaps (single letters share one width) so the
    // row reads evenly instead of as a ragged run.
    this.chip.innerHTML = `
      <button class="rc-shortcuts__x" aria-label="Hide shortcuts">×</button>
      <b class="rc-shortcuts__head">Keys</b>
      <span class="rc-shortcuts__grp"><kbd>1</kbd><kbd>9</kbd><span>add</span></span>
      <span class="rc-shortcuts__grp"><kbd>Del</kbd><span>delete</span></span>
      <span class="rc-shortcuts__grp"><kbd>↑↓</kbd><kbd>←→</kbd><span>tune</span></span>
      <span class="rc-shortcuts__grp"><kbd>Z</kbd><span>undo</span></span>
      <span class="rc-shortcuts__grp"><kbd>Space</kbd><span>ride</span></span>
      <span class="rc-shortcuts__grp"><kbd>R</kbd><span>recenter</span></span>
      <span class="rc-shortcuts__grp"><kbd>C</kbd><span>camera</span></span>`;
    (this.chip.querySelector('.rc-shortcuts__x') as HTMLElement).addEventListener(
      'click', () => { this.chip.dataset['hidden'] = 'true'; },
    );
  }

  private onKey = (e: KeyboardEvent): void => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.metaKey || e.ctrlKey) {
      if (e.key.toLowerCase() === 'z') { e.preventDefault(); this.hooks.undo(); }
      return;
    }
    if (e.key >= '1' && e.key <= '9') { this.hooks.addPaletteIndex(Number(e.key) - 1); return; }
    switch (e.key) {
      case 'Delete': case 'Backspace': e.preventDefault(); this.hooks.deleteSelected(); break;
      case 'ArrowUp': e.preventDefault(); this.hooks.nudge('primary', 1); break;
      case 'ArrowDown': e.preventDefault(); this.hooks.nudge('primary', -1); break;
      case 'ArrowRight': e.preventDefault(); this.hooks.nudge('secondary', 1); break;
      case 'ArrowLeft': e.preventDefault(); this.hooks.nudge('secondary', -1); break;
      case 'Escape': this.hooks.deselect(); break;
      case ' ': e.preventDefault(); this.hooks.testRide(); break;
      case 'r': case 'R': this.hooks.recenter(); break;
      case 'c': case 'C': this.hooks.cycleCamera(); break;
    }
  };
}
