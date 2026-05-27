import type { Level } from './types';
import { level01 } from './level01';
import { level02 } from './level02';
import { level03 } from './level03';
import { level04 } from './level04';
import { level05 } from './level05';
import { sandbox } from './sandbox';

// v5+ FRQ curriculum: five AP Physics C free-response levels (level01..05)
// followed by the free-build sandbox (id 9, kept). L6 (Grand Circuit) was
// removed 2026-05-28 — capstone was a debug-time-sink for the build budget;
// file archived at projects/rollercoaster-game/archives/levels-v5-removed/.
export const LEVELS: Level[] = [
  level01, level02, level03, level04, level05, sandbox,
];

export const getLevel = (id: number): Level =>
  LEVELS.find((l) => l.id === id) ?? LEVELS[0]!;
