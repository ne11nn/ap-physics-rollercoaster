# Curriculum Design

This is the design rationale for the levels. Not a build checklist, just why the curriculum is shaped the way it is and what each level is supposed to teach.

I designed the curriculum and the questions. The physics, the AP-C progression, and the way each level forces a specific calculation are my calls. I used AI assistance to implement the levels and to help me research what real AP exam questions look like so I could match the bar. The pedagogy is mine.

## The core idea

Early versions of the game had a flaw I couldn't get past. They were build challenges. Get the cart from start to goal while ticking off a checklist, has a loop, has a peak, max g under some number. The problem is that none of those objectives demand a calculation. Any track that physically reaches the goal wins, so a student can clear a level without doing a single line of physics. That's the opposite of what I wanted.

So I changed the whole model. Instead of "build anything that reaches the goal," each level pre-places a locked physics object that carries an exact force law or coefficient, and then sets a precise end-state target. A final velocity in a tight tolerance. A kinetic energy budget. A speed at a specific gate. A landing zone for a projectile. The only way to hit a target like that is to read the physics off the object, do the integral or the kinematics on paper, and back-solve the rest of the track. Guessing stops working because the tolerance is tight enough that you have to be right.

That's the thesis of the whole curriculum. Make the simulation real, then make the win condition a number you can only hit by calculating it.

## From build challenge to AP free-response

The biggest design decision was reframing every level as an actual AP Physics C free-response question, an FRQ. Not "build a coaster," but "here is a scenario with given quantities, derive the answers, then build the track to realize the scenario and let the simulation confirm your derivation." The simulation is the answer key. You solve the FRQ on paper, set the track to match, run it, and the engine tells you whether your numbers were right.

There's a subtlety that shaped the levels. A pure energy-conservation objective can't be a challenge if everything is fixed, because conservation pins the answer. So the free variable in each level is the player's choice, usually a release height or a spring compression or a slope steepness, and the objective is a quantity measured after the fixed object does its work. You change one input, and the whole chain of physics recomputes. That "change one variable, everything changes" feel is exactly how a good FRQ behaves, and it's what makes the level a real problem instead of a fixed demonstration.

Each level exposes a single primary knob that drives the question. Drag that knob in the 3D scene or move the matching slider, and the locked geometry and the answers update in lock-step. One knob, one main variable, so the student is always reasoning about one degree of freedom at a time.

## The levels and the AP-C progression

The final curriculum is built so the calculus gets heavier as you go, and so each level maps to a distinct AP-C topic. The idea is that a student plays them in order and walks through Units 1 to 3 the way the syllabus runs.

**Level 1, Launch Gap.** Kinematics and projectile motion. A spring launches the cart off a ramp across a gap. The student integrates the vertical acceleration twice to get the trajectory (kinematics as integration, which is the AP-C way of framing it), then optimizes the launch to clear the gap. The one calculus move is the optimization, finding the release height that maximizes range. This is the gentlest entry and it teaches that kinematics is integration, not just plug-in formulas.

**Level 2, Vertical Loop.** Newton's second law and circular motion. This is the classic loop problem, the same archetype as a real released AP exam FRQ. The student uses the critical-speed condition at the top, where the normal force can't go negative, combined with energy conservation, to derive the minimum height, h_min = 2.5R. There's deliberately little calculus here because the real AP loop FRQs are algebra-heavy, Newton's second law plus energy conservation. I also have the student compute the felt g-force at the bottom, 1 + 2h/R, because that connects the abstract physics to what the rider actually experiences.

**Level 3, Friction Flat.** Work-energy theorem with a non-conservative force. The cart crosses a rough flat zone. The calculus move is setting up the friction work as the integral of f over the length for a constant f = μmg, then evaluating it. The rest is the work-energy theorem, solving for the release height that supplies the goal energy plus the friction toll. The misconception I'm killing is that friction loss depends on speed; it depends on the path length through the zone.

**Level 4, Spring Launcher.** Springs and simple harmonic motion. The student recognizes the SHM differential equation from Newton's second law on a spring, m·x'' = −kx, identifies the angular frequency, and states the period. Per the AP-C bar, students recognize the ODE form and state the sinusoidal solution; they don't solve the ODE from scratch. Then they back-solve the spring compression that launches the cart to the target. This is where springs connect to oscillation.

**Level 5, Quadratic Drag.** This is the calculus and differential-equations level, the F = bv² archetype. The student writes Newton's second law with a velocity-dependent drag force, finds the terminal velocity by setting acceleration to zero, and sets up the separable ODE. The build-confirm needs the closed-form v²(x) from a substitution, which sits right at the edge of AP-C scope, so I keep it as the level's hardest derivation. Importantly, I do not ask for the full closed-form v(t) with a tanh, because that's beyond AP-C. Terminal velocity plus the ODE setup is the real exam bar.

There's also a capstone-style level that chains a spring launch into a loop, a friction zone, and a projectile gap, so a student has to carry an energy budget through every primitive at once. It's the "put it all together" problem.

## Designing the FRQs to match the real exam

This is the part I cared about most, and the part where I had to be honest with myself. My first pass at the FRQs overshot. Too many parts per question, seven or eight. Too many invented parameters like variable-friction and anharmonic springs and damped oscillation. Too many derivations that were past AP-C, like a closed-form v(t) for quadratic drag or an extremum of dN/dθ on the loop. It looked rigorous but it wasn't calibrated. I rated that version about an 8 out of 10 in difficulty against an original that was maybe a 3, when my target was a 6.

So I went and looked at actual College Board AP-C Mechanics free-response questions from released exams, 2008 through 2021. The real bar turned out to be much tighter than my first guess, and that research is what set the standard. The real exam runs about four to five parts per FRQ. It uses exactly one genuine calculus move per question, sometimes two if both are routine. The scenario stays fixed; the exam does not swap the model halfway through the question. And quadratic drag stays at "set up the ODE, find terminal velocity, sketch it," because the closed-form solution is out of scope.

I dialed every level back to that bar. Five parts each. One real calculus move per level. No model swaps mid-question. The scenario for each level stays put from part (a) to the end. That calibration step, going and reading the actual exam questions before finalizing mine, is what made the FRQs read like the real thing instead of like my imagination of the real thing.

A couple of design rules fell out of this. Every part has a symbolic answer that's graded as a formula across sampled values, so an answer like 2.5R is correct for any R, not just the one in front of you. That forces real algebra instead of memorizing a number. And every numeric answer is something the simulation can independently confirm, which closes the loop between "I solved it" and "the physics agrees."

## What every level keeps

A few things carry through every level because they're the parts that actually teach.

Each level has a concept line stating the AP idea in plain terms with the governing equation. Each has a hint that gives the solving strategy and names the specific misconception it's trying to kill, like the friction-depends-on-speed error or the work-is-a-rectangle error. After a run, the objective panel shows the measured value against the target with a signed difference, so the student sees not just that they were wrong but which direction they were wrong and by how much. That signed feedback is the single most useful teaching addition, because it tells a student which way to revise their math.

The in-world labels render the actual force law in proper math notation floating over each object in the 3D scene, so the physics you need is right there on the thing you're looking at, not buried in a menu.

## Where the curriculum could still grow

A few things I deliberately left out of scope so the curriculum stayed focused on Units 1 to 3. Time-dependent impulse and F(t) mechanics. A full ODE solver for arbitrary drag. Moving targets and timed doors. Variable gravity. These are real extensions, but each one pulls the game past the AP-C: Mechanics syllabus I was targeting, so I parked them. The clothoid loop is the one I most want to add, because a realistic variable-radius loop would let the loop levels read a true ~5 g instead of bottoming out, and that would sharpen the safety-versus-thrill teaching point.
