import type { CarState } from './types';

export const makeCar = (s = 0, v = 0): CarState => ({ s, v, eThermal: 0 });
