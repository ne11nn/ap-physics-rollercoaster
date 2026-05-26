import type { AudioManager } from '../audio/AudioManager';
import './v2.css';

/**
 * Compact mute/unmute HUD chip — top-right corner, below the FRQ panel.
 * Uses rc-* design tokens (bone panel, coral accent, hard border).
 * Speaker-icon SVG flips between full and muted glyph.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

function speakerSvg(muted: boolean): SVGSVGElement {
  const el = document.createElementNS(SVG_NS, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', '2');
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('class', 'rc-icon');
  el.setAttribute('aria-hidden', 'true');
  if (muted) {
    // Speaker with X (muted)
    el.innerHTML =
      '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>' +
      '<line x1="23" y1="9" x2="17" y2="15"/>' +
      '<line x1="17" y1="9" x2="23" y2="15"/>';
  } else {
    // Speaker with waves (unmuted)
    el.innerHTML =
      '<polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>' +
      '<path d="M15.54 8.46a5 5 0 0 1 0 7.07"/>' +
      '<path d="M19.07 4.93a10 10 0 0 1 0 14.14"/>';
  }
  return el;
}

export class MuteButton {
  readonly el: HTMLElement;
  private btn: HTMLButtonElement;
  private audio: AudioManager;

  constructor(audio: AudioManager) {
    this.audio = audio;
    this.el = document.createElement('div');
    this.el.className = 'rc-root rc-mute';

    this.btn = document.createElement('button');
    this.btn.type = 'button';
    this.btn.className = 'rc-mute__btn';
    this.btn.setAttribute('aria-label', audio.isMuted ? 'Unmute sound' : 'Mute sound');
    this.btn.setAttribute('aria-pressed', String(audio.isMuted));
    this.btn.title = audio.isMuted ? 'Unmute sound' : 'Mute sound';
    this.btn.append(speakerSvg(audio.isMuted));

    this.btn.addEventListener('click', () => {
      this.audio.init(); // ensure context alive
      this.audio.toggleMute();
      this.render();
    });

    this.el.append(this.btn);
  }

  private render(): void {
    const muted = this.audio.isMuted;
    this.btn.setAttribute('aria-pressed', String(muted));
    this.btn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    this.btn.title = muted ? 'Unmute sound' : 'Mute sound';
    this.btn.replaceChildren(speakerSvg(muted));
  }
}
