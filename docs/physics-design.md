# Physics Engine Design

This is how I designed the physics engine behind the roller-coaster game, and the reasoning behind each choice. The goal was simple to state and hard to pull off. I wanted a coaster you build in 3D where the simulation is real physics, not a fake animation, so that every level forces you to actually do the AP Physics C math to win. If the numbers in the world are real, then "guess and check" stops working and you have to calculate.

I built this with AI assistance. I worked out the physics, decided what each piece had to model, and set the tests that prove the engine is correct. The AI helped me turn those decisions into TypeScript and worked through the implementation with me. Think of it like a very fast pair-programmer that I directed.

## The core simulator

The cart is a point mass riding along a 1D path through 3D space. The track is parameterized by arc length s, so "where am I on the track" is one number, and position, tangent, and the local up-direction are all functions of s.

A few decisions drove the whole core.

I used Velocity Verlet for the time integration. It is stable, it conserves energy well over long rides, and it is the standard choice for this kind of mechanics simulation. Every step it asks the track for the applied force at the current s, adds gravity, projects onto the tangent, and advances. Friction and any booster or brake forces feed in through that same applied-force call, so the integrator itself never had to change when I added new force types. That was deliberate. I wanted the new physics to bolt onto the side of the integrator instead of rewriting it.

The track itself is a Catmull-Rom spline through control points. The builder samples every piece at one shared arc-length spacing. This matters more than it sounds. If you mix a densely sampled curve with a sparsely sampled straight, the spline overshoots at the seam and you get a phantom curvature spike, hundreds or thousands of g out of nowhere. I keep every piece at the same sample spacing and the solvability tests catch any spike that sneaks in.

For the local frame along the track (which way is "up" for the cart), I used a rotation-minimizing frame. A naive frame flips the cart upside down going around curves. The rotation-minimizing frame carries the up-vector smoothly along the path so the cart stays oriented correctly, including through a loop.

Normal force is computed as a signed quantity. The sign tells you whether the track is pushing the cart from below or pulling it from outside, which is exactly the information you need to detect when a cart leaves the track at the top of a loop. If the required normal force would have to pull inward and the track can only push, the cart detaches. That detach check is the physics behind "you didn't have enough speed at the top of the loop."

## Physics primitives

The center of the design is a set of physics "characterizations." A characterization is a small data tag attached to a track piece that says what physics law that piece obeys. The piece carries the exact numbers a student needs to read off an in-world label, plus the code to evaluate its force or its energy effect. This is the part that makes the game teach instead of just look pretty.

Here are the primitives I designed.

**Spring launcher.** A start piece that replaces "released from rest at height y0" with "compressed a spring by x and let go." The stored energy is the spring PE, U = ½kx², and the launch speed is v0 = x·sqrt(k/m). The student picks the compression x within a max range. This is the cleanest possible entry point for energy conservation because the input energy is a formula the student controls directly.

**Friction zone.** A flat track segment carrying a coefficient mu and a length L. On the flat case the energy lost is E_lost = μmgL, which is the formula I wanted students to use. I restricted friction zones to straight pieces on purpose. The general path-integral friction along a curved slope is correct in the engine, but as a teaching object I did not want students integrating friction along a curve. Keeping the zone flat makes the work-energy bookkeeping a clean subtraction.

**Variable force (booster and brake).** A piece that applies a force that varies along its length, F(s), not a constant. This is the heart of the AP-C work integral. I shipped three shapes, each chosen because it has a clean closed-form work integral that a student can actually compute on paper.

- Linear, F(s) = F0·(1 − s/L), work W = F0·L/2. The area is a triangle.
- Sinusoidal, F(s) = F0·sin(πs/L), work W = 2·F0·L/π.
- Quadratic, F(s) = F0·(1 − (s/L)²), work W = 2·F0·L/3.

A brake is the same code with the opposite sign. The point of these is that the student has to compute W as the integral of F·ds, the area under the curve, and then plug that work into the energy balance. The misconception I am targeting is students treating the work as F0·L (a rectangle) instead of the actual area.

**Banked curve.** A curve whose local frame is rotated about the tangent by a bank angle, so the track tilts inward. The bank ramps from zero at the entry, up to the full angle at the midpoint, and back to zero at the exit, which keeps the frame smooth and stops the normal force from spiking at the seams. At the no-slip speed v* = sqrt(g·ρ·tan(θ)) the normal force sits exactly perpendicular to the banked surface and you feel no sideways push. Above or below that speed the normal force tilts and you feel lateral g. This is the Unit 3 circular-motion-with-banking problem made physical.

**Precise loop.** A vertical loop with a locked radius. The physics the student must do is the critical-speed condition. At the top of the loop gravity has to supply at least the centripetal force, so v_top² ≥ gR, and energy conservation turns that into a minimum release height h ≥ 2.5R. Loop levels can demand a final speed and a complete loop at the same time, which forces the student to satisfy both the critical-speed floor and the goal speed.

One honest limitation here. A circular loop sampled by the spline has a curvature mismatch at the bottom seam and the apex, which produced a fake g-spike and a phantom detach. My fix was to substitute the loop's true design curvature, 1/radius, inside the loop span for the normal-force, g-force, and detach math. That keeps the loop physics honest at the entry and at the critical-speed test even though the spline geometry is imperfect. The real long-term fix is a variable-radius clothoid loop, which is how real coasters avoid the 6 g bottom-out. I noted that as future work rather than fake it.

**Ballistic / projectile phase.** When the cart reaches the end of a launch ramp, the simulator stops doing track-bound integration and switches to closed-form projectile motion. No track, no friction, just

    r(t) = r0 + v0·t − ½·g·t²·ĵ
    v(t) = v0 − g·t·ĵ

The cart literally flies through the air and either lands in the catch zone or misses. This is Unit 1 projectile motion, and the student solves the range equation R = v0²·sin(2θ)/g for the launch speed they need, then back-solves the release height that produces it.

**Speed gate.** A checkpoint placed at a chosen arc length. The simulator records the cart's speed the first time it crosses that point. Levels can require "pass the gate at v ± tolerance," which makes the student back-solve the energy state at a specific point on the track rather than just at the end.

## Energy accounting

The simulator tracks the full energy budget across a ride, and that budget is the spine of the curriculum. At any moment the total mechanical energy is kinetic plus gravitational potential, ½mv² + mgy. The things that change it are accounted for explicitly:

- A spring launcher adds ½kx² at the start.
- A variable force adds or removes its work integral, the area under F(s).
- A friction zone removes μmgL as heat, tracked as accumulated thermal energy.

After a run the engine reports the final speed, the final kinetic energy, the speed sampled at each gate, the total energy lost to friction, and the landing position if the cart went ballistic. Every level objective reads off one of those numbers. So when a level says "arrive at 14 m/s," it is checking a real measured quantity that came out of a real energy budget, which means the only way to hit it is to have done the energy bookkeeping right.

## AP-C unit mapping

I built the primitives so each one lines up with a specific part of the AP Physics C: Mechanics syllabus, Units 1 through 3.

| Primitive | AP-C topic |
|---|---|
| Spring launcher | Unit 2, work-energy and spring PE |
| Friction zone | Unit 2, non-conservative work |
| Variable force F(s) | Unit 2, work as the integral of a variable force |
| Banked curve | Unit 3, circular motion with banking |
| Precise loop | Unit 3, circular motion and the critical-speed condition |
| Ballistic phase | Unit 1, projectile motion and kinematics |

This mapping is the reason the engine exists. Each level later in the curriculum is anchored to one of these and asks for exactly the calculation that AP-C asks for.

## How I tested it

I did not trust the engine until each piece of physics was checked against a closed-form answer I could compute by hand. The test strategy has a few layers.

Per-primitive unit tests check the math directly. The variable-force tests confirm that the simulated work matches F0·L/2, 2·F0·L/π, and 2·F0·L/3 for the three shapes, within about 1 percent. The friction test confirms the energy lost on a flat segment equals μmgL. The ballistic test confirms the landing position for a known v0, angle, and g. The banked-curve test confirms the lateral g is near zero at exactly v*. These are the tests that prove the physics is right, because they compare the simulation to the textbook formula.

The core simulator has its own mandatory gate tests for energy conservation, the loop-detach condition, normal force, and arc-length sampling, plus regression tests. When I added the primitives I kept these green by gating all the new code behind characterization checks, so a piece with no characterization behaves exactly like it did before and the existing physics never shifted.

On top of those, every level has a solvability test. The test builds the canonical track from the level's own hint, the same recipe shown to the student, runs the full simulation headlessly to the end, and asserts that the level's objective is actually met. If a level can't be solved by following its hint, that test fails and it's a bug I have to fix before shipping. This is what stops me from publishing a level whose math doesn't close. The final suite runs well over a hundred of these tests and they all pass.

The thing I'm proudest of in the testing is that the level-solvability harness runs the exact same pipeline the live game runs. It isn't a simplified copy. So when a level passes its test, it passes because the real engine produced a real number that matched the real objective, which is the same thing that happens when you play it in the browser.
