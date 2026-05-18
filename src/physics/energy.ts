import type { CarState, SimConfig } from './types';
import type { Track3D } from './Track3D';

// The energy budget. In a closed accounting KE + PE + E_thermal is conserved;
// the stacked energy bar and the CSV export both read from budget() so the HUD
// and the exported data can never disagree.
export interface EnergyBudget {
  ke: number;
  pe: number;
  thermal: number;
  total: number;
}

export const ke = (st: CarState, cfg: SimConfig): number =>
  0.5 * cfg.mass * st.v * st.v;

export const pe = (st: CarState, track: Track3D, cfg: SimConfig): number =>
  cfg.mass * cfg.g * track.positionAt(st.s)[1];

export const budget = (
  st: CarState,
  track: Track3D,
  cfg: SimConfig,
): EnergyBudget => {
  const k = ke(st, cfg);
  const p = pe(st, track, cfg);
  const t = st.eThermal;
  return { ke: k, pe: p, thermal: t, total: k + p + t };
};
