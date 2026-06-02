# How the physics works

Quick notes on the engine. The whole point is the sim is real, so you can't guess your way through a level. You do the AP-C math or you don't win.

I built it with AI help. I worked out the physics and set the tests that prove it's right, and the AI did a lot of the actual TypeScript.

## Core sim

- Cart's a point mass on a 1D arc-length track through 3D. Where you are on the track is one number, s.
- Velocity Verlet for stepping. Stable, holds energy over long rides.
- Each step asks the track for the applied force at s, adds gravity, projects onto the tangent, advances. Friction and booster/brake forces come in through that same call, so the integrator never changed when I added new force types.
- Track's a Catmull-Rom spline. Every piece samples at one shared arc-length spacing. Mix a dense curve with a sparse straight and the spline overshoots at the seam, which throws a fake curvature spike worth hundreds of g.
- Rotation-minimizing frame for "which way is up," so the cart stays oriented through a loop instead of flipping.
- Normal force is signed. The sign says push vs pull, which is how you catch a cart leaving the track at the top of a loop. If the track would have to pull inward and it can only push, the cart detaches.

## Primitives (each one an AP-C topic)

- Spring launcher. U = ½kx², launch speed v0 = x·sqrt(k/m). You pick the compression.
- Friction zone. Flat segment, energy lost E = μmgL. Kept it flat on purpose so the bookkeeping is a clean subtraction.
- Variable force F(s), the work-integral piece. Three shapes, each with a clean closed form:
  - linear, W = F0·L/2
  - sinusoidal, W = 2·F0·L/π
  - quadratic, W = 2·F0·L/3
  - Brake is the same with the sign flipped. The misconception I'm after is treating the work as F0·L, a rectangle, instead of the real area.
- Banked curve. No-slip speed v* = sqrt(g·ρ·tanθ). At v* you feel no sideways push, off it you feel lateral g.
- Precise loop. Critical speed at the top gives h ≥ 2.5R. A circular loop on the spline spikes curvature at the bottom seam and apex, so I sub in the loop's true 1/R inside the loop span for the normal-force, g, and detach math. Real fix later is a clothoid loop.
- Projectile phase. Off the launch ramp it switches to closed form, r(t) = r0 + v0·t − ½g·t²·ĵ. You solve the range R = v0²·sin(2θ)/g.
- Speed gate. Records the cart's speed the first time it crosses a chosen s. Levels can ask "pass at v ± tol."

## Energy budget

- Total mech energy is ½mv² + mgy. Spring adds ½kx². Friction removes μmgL as heat.
- After a run the engine reports final speed, KE, gate speeds, friction loss, and the landing spot. Every objective reads off one of those, so hitting the target means the energy math was right.

## Testing

- Each primitive checked against its closed-form formula. The three work shapes within ~1%, friction = μmgL, banked lateral g ≈ 0 at v*, projectile landing for known v0, θ, g.
- Core gate tests for energy conservation, loop detach, normal force, sampling.
- Every level has a solvability test that builds the track from its own hint, runs the full sim headlessly, and checks the objective is met. Same pipeline the live game runs. 100+ tests, all green.
