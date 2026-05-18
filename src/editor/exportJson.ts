import type { Vec3 } from '../physics/vec3';
import type { SimConfig } from '../physics/types';
import { triggerDownload } from './exportCsv';

// Track JSON: a portable description of a track + its physics setup, for the
// sandbox/editor (export your design, re-import it later, or share it).

export interface TrackJson {
  format: 'rcg-track';
  version: 1;
  title: string;
  controlPoints: [number, number, number][];
  closed: boolean;
  cfg: SimConfig;
  start: { s: number; v: number };
}

export function trackToJson(t: {
  title: string;
  controlPoints: Vec3[];
  closed?: boolean;
  cfg: SimConfig;
  start: { s: number; v: number };
}): string {
  const data: TrackJson = {
    format: 'rcg-track',
    version: 1,
    title: t.title,
    controlPoints: t.controlPoints.map((p) => [p[0], p[1], p[2]]),
    closed: t.closed ?? false,
    cfg: { ...t.cfg },
    start: { ...t.start },
  };
  return JSON.stringify(data, null, 2);
}

export function trackFromJson(src: string): TrackJson {
  const o = JSON.parse(src) as unknown;
  if (!isTrackJson(o)) throw new Error('Not a valid rcg-track JSON file');
  return o;
}

function isTrackJson(o: unknown): o is TrackJson {
  if (typeof o !== 'object' || o === null) return false;
  const r = o as Record<string, unknown>;
  if (r.format !== 'rcg-track') return false;
  if (!Array.isArray(r.controlPoints) || r.controlPoints.length < 2)
    return false;
  for (const p of r.controlPoints) {
    if (
      !Array.isArray(p) ||
      p.length !== 3 ||
      !p.every((n) => typeof n === 'number' && Number.isFinite(n))
    )
      return false;
  }
  const cfg = r.cfg as Record<string, unknown> | undefined;
  if (
    !cfg ||
    typeof cfg.g !== 'number' ||
    typeof cfg.mass !== 'number' ||
    typeof cfg.mu !== 'number' ||
    typeof cfg.drag !== 'number'
  )
    return false;
  return true;
}

export function downloadJson(filename: string, json: string): void {
  triggerDownload(filename, new Blob([json], { type: 'application/json' }));
}
