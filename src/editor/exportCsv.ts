import type { CarState, SimConfig } from '../physics/types';
import type { Track3D } from '../physics/Track3D';
import { budget } from '../physics/energy';
import { normalForceMag } from '../physics/forces';

// CSV run export. DoD: the exported numbers must match the in-game readouts
// EXACTLY. We guarantee that by deriving every column from the SAME functions
// the HUD uses — budget() for KE/PE/E_thermal and normalForceMag() for |N| —
// sampled from the SAME CarState the simulation advanced. A RunRecorder is fed
// one sample per physics step by the game loop, so the file is the literal
// history that was displayed, not an independent re-derivation.

export interface RunSample {
  t: number;
  x: number;
  y: number;
  z: number;
  v: number;
  ke: number;
  pe: number;
  eThermal: number;
  N: number;
}

export class RunRecorder {
  private rows: RunSample[] = [];

  reset(): void {
    this.rows = [];
  }

  sample(t: number, st: CarState, track: Track3D, cfg: SimConfig): void {
    const r = track.positionAt(st.s);
    const b = budget(st, track, cfg);
    const N = normalForceMag(track.frameAt(st.s), st.v, cfg);
    this.rows.push({
      t,
      x: r[0],
      y: r[1],
      z: r[2],
      v: st.v,
      ke: b.ke,
      pe: b.pe,
      eThermal: b.thermal,
      N,
    });
  }

  get count(): number {
    return this.rows.length;
  }

  samples(): readonly RunSample[] {
    return this.rows;
  }

  csv(): string {
    return toCsv(this.rows);
  }
}

const COLS: (keyof RunSample)[] = [
  't',
  'x',
  'y',
  'z',
  'v',
  'ke',
  'pe',
  'eThermal',
  'N',
];
const HEADER = 't,x,y,z,v,KE,PE,E_thermal,N';

export function toCsv(rows: readonly RunSample[]): string {
  const lines = [HEADER];
  for (const r of rows) {
    lines.push(COLS.map((c) => fmt(r[c])).join(','));
  }
  return lines.join('\n') + '\n';
}

// Stable, full-precision-but-trimmed formatting so the CSV is byte-identical
// for the same run and round-trips without lossy surprises.
function fmt(x: number): string {
  if (!Number.isFinite(x)) return '0';
  return Number(x.toFixed(6)).toString();
}

export function downloadCsv(filename: string, rows: readonly RunSample[]): void {
  const blob = new Blob([toCsv(rows)], { type: 'text/csv' });
  triggerDownload(filename, blob);
}

export function triggerDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
