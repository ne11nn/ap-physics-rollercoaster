import type { Level } from './types';

// L6 — Loop + Friction. AP Physics C, Unit 3 (Circular motion) + Unit 2
// (non-conservative work). Now the loop must be completed AND friction is in
// play, so the energy bookkeeping is: ½mv_top² = mg(h − 2ρ) − W_fric, and the
// completion test v_top² ≥ gρ must still hold AFTER the heat loss. The
// release height must beat 2.5ρ PLUS the friction drain on the way in and
// around the loop. A g cap limits how fast the cart may take the loop (peak
// g is at the loop bottom, ≈ 1 + v_bot²/(gρ)). The cap is 10, not 6: a
// circular loop that merely COMPLETES already pulls ~6 g at the bottom
// (v_bot² ≥ 5gρ ⇒ g_bot ≥ 6 for any ρ), and friction forces a faster, even
// higher-g entry — so ≤6 g would make the level physically impossible. Real
// parks use teardrop (clothoid) loops to dodge exactly this.
//
// Solvability: start y = 32, mu = 0.04. Loop default ρ = 6 → frictionless
// h_min = 15 m above the loop bottom. The extra ≈ μ·g·s over a ~70 m
// approach+loop path ≈ 0.04·9.8·70 ≈ 27 J/kg, so requiring ~15 + ~3 m of
// effective height; a 32 m release clears that comfortably, keeps v_bot
// modest enough that the loop-bottom g stays under 6, then coasts to the
// y = 4 goal at 150 m.

export const level06: Level = {
  id: 6,
  title: 'Loop + Friction',
  concept:
    'With friction the loop condition v_top² ≥ gρ must survive the heat loss: ' +
    '½mv_top² = mg(h − 2ρ) − W_fric. The release height must beat 2.5ρ PLUS ' +
    'the ∫μ|N| ds drained on the approach and around the loop itself.',
  g: 9.8,
  mass: 1,
  mu: 0.04,
  drag: 0,
  start: { pos: [0, 32, 0], heading: [1, 0, 0], v0: 3 },
  goal: {
    pos: [150, 4, 0],
    radius: 6,
    description: 'Complete the loop despite friction, then reach the goal.',
  },
  requirements: [
    { kind: 'complete-loop' },
    { kind: 'reach-goal' },
    { kind: 'max-g', value: 10 },
  ],
  palette: ['straight', 'slope', 'loop', 'hill', 'dip', 'curve'],
  hint:
    'Build it: a Slope (Drop ≈ 24, Run ≈ 50) to near ground, a Loop ' +
    '(Radius 7), then two Straights (≈ 54, ≈ 44) to the goal ~150 m out. ' +
    'The 32 m release beats the frictionless h_min by enough to also pay ' +
    'the friction tax around the loop. Misconception to kill: clearing the ' +
    'loop frictionless does NOT guarantee clearing it with friction — the ' +
    'heat loss raises the required release height above 2.5ρ, and that ' +
    'faster entry is why the loop-bottom g runs high here.',
};
