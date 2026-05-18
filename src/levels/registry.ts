import type { Level } from './types';
import { level01 } from './level01';
import { level02 } from './level02';
import { level03 } from './level03';
import { level04 } from './level04';
import { level05 } from './level05';
import { level06 } from './level06';
import { level07 } from './level07';
import { level08 } from './level08';
import { sandbox } from './sandbox';

// v2 build-challenge levels: the AP Physics C Units 1-3 progression
// (level01..08) followed by the free-build sandbox (id 9). Same array shape
// and order the app and tests depend on.
export const LEVELS: Level[] = [
  level01,
  level02,
  level03,
  level04,
  level05,
  level06,
  level07,
  level08,
  sandbox,
];

export const getLevel = (id: number): Level =>
  LEVELS.find((l) => l.id === id) ?? LEVELS[0]!;
