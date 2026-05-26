import type { FailureKind } from './types';

// Every failure names the physics with the actual numbers — never just
// "try again". Templates use only quantities the caller can always supply:
//   v        speed at failure (m/s)
//   s        arc-length position (m)
//   height   height at failure (m)
//   eThermal energy converted to heat so far (J)
//   rho      local radius of curvature (m)        [loop-top-detach]
//   vHave2   v^2 at failure (m^2/s^2)             [loop-top-detach]
//   vNeed2   v^2 required for contact here        [loop-top-detach]
//   dh       extra release height needed (m)      [loop-top-detach]
//   gForce   rider g-force                        [excessive-g-force]
//   dist     miss distance past the catch pad (m) [landed-outside-catch]
export function diagnose(kind: FailureKind, d: Record<string, number>): string {
  const f = (x: number | undefined) => (x ?? 0).toFixed(2);
  switch (kind) {
    case 'loop-top-detach':
      return `Car lost contact on the loop (ρ≈${f(d.rho)} m). The track can only push, not pull: the centripetal requirement needed v² ≥ ${f(d.vNeed2)} m²/s² here, but v² was only ${f(d.vHave2)}. ${
        d.eThermal && d.eThermal > 0.5
          ? `Friction has already drained ${f(d.eThermal)} J to heat — lower the friction slider`
          : `Raise the release height by Δh ≥ ${f(d.dh)} m`
      } so the car keeps v² ≥ gρ over the top.`;
    case 'insufficient-energy-to-summit':
      return `Car ran out of kinetic energy and stalled at height ${f(d.height)} m (v→0) before reaching the goal. Friction converted ${f(d.eThermal)} J of mechanical energy to heat on the way — by the work–energy theorem that is exactly the energy missing. Lower the friction slider or start higher.`;
    case 'exceeded-track-end':
      return `Car reached the end of the track at v=${f(d.v)} m/s without meeting the goal. Extend the track or lower the starting energy.`;
    case 'excessive-g-force':
      return `Rider experienced ${f(d.gForce)} g at s=${f(d.s)} m (ρ≈${f(d.rho)} m). Above 6 g is unsafe. Reduce the speed there or increase the radius of curvature.`;
    case 'landed-outside-catch':
      return `Cart landed outside the catch zone (off by ${f(d.dist)} m). Adjust the release height to change the launch speed off the ramp so the projectile reaches the catch zone.`;
  }
}
