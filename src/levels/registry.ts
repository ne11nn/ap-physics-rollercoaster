import type { Level } from './types';
import { level01 } from './level01';
import { level02 } from './level02';
import { level03 } from './level03';
import { level04 } from './level04';
import { level05 } from './level05';
import { level06 } from './level06';
import { sandbox } from './sandbox';

// v4 FRQ curriculum: six AP Physics C free-response levels (level01..06)
// followed by the free-build sandbox (id 9, kept). Same array shape the app and
// tests depend on.
export const LEVELS: Level[] = [
  level01, level02, level03, level04, level05, level06, sandbox,
];

export const getLevel = (id: number): Level =>
  LEVELS.find((l) => l.id === id) ?? LEVELS[0]!;
