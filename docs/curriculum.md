# The levels

Quick notes on what each level teaches. The calc gets heavier as you go, and they walk through AP-C Units 1 to 3 in order.

I designed the levels and wrote the questions. I used AI to help build them and to dig up what real AP exam questions look like so I could match the bar.

## The idea

- Every level is basically an AP free-response question. Read a scenario with given quantities, derive the answers on paper, build the track to match, and the sim confirms your numbers.
- Each one locks a physics object with an exact force law, then sets a tight end-state target (a final speed, a KE budget, a gate speed, a landing zone). The tolerance is tight enough that guessing fails.
- One knob per level (release height, spring compression, slope). Change it and the whole chain recomputes, so you reason about one variable at a time.

## The levels

- L1 Launch Gap. Kinematics and projectile motion. A spring fires the cart off a ramp across a gap. Integrate the trajectory, optimize the launch to clear it.
- L2 Vertical Loop. Newton's 2nd and circular motion. Critical-speed condition at the top gives h_min = 2.5R. Also compute the felt g at the bottom, 1 + 2h/R.
- L3 Friction Flat. Work-energy with a non-conservative force. Friction toll is μmg over the length, so solve for the release height that covers the goal energy plus the toll. Kills the "friction depends on speed" idea.
- L4 Spring Launcher. Springs and SHM. Recognize m·x'' = −kx, state the period, back-solve the compression that hits the target.
- L5 Quadratic Drag. The calc and ODE level, F = bv². Newton's 2nd with velocity-dependent drag, terminal velocity at a = 0, set up the separable ODE. No closed-form v(t) with a tanh, that's past AP-C.
- Capstone. Chains a spring launch into a loop, a friction zone, and a projectile gap. Carry one energy budget through all of it.

## Matching the real exam

My first pass at the FRQs overshot. Seven or eight parts each, invented parameters, derivations past AP-C. Looked rigorous, wasn't calibrated. I rated it about an 8 when I wanted a 6.

So I stopped guessing and read actual released AP-C Mechanics FRQs, 2008 to 2021. The real bar is tighter. About 4-5 parts, one genuine calculus move per question, scenario stays fixed. I dialed every level back to that. Turns out if you're matching a real benchmark you go read the real thing first.

## A couple notes

- Answers are graded as formulas across sampled values, so 2.5R is right for any R. Forces real algebra instead of memorizing a number.
- After a run the panel shows measured vs target with a signed difference, so you see which way you were off and by how much.
- Force laws render in real math notation floating over each object in the scene.
