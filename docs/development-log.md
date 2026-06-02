# Development Log

This is the story of how the project actually evolved, from the first idea to the version I'm submitting. I'm writing it honestly. I directed the whole thing, made the physics and design and curriculum calls, and used AI assistance to write a lot of the code and to work through problems with me. Where I leaned on the AI, I'll say so. Where a decision was mine, that's because it was.

## What I set out to build

I wanted a 3D web game that teaches AP Physics C: Mechanics, Units 1 through 3, by letting you design and ride roller coasters. The non-negotiable from day one was that the simulation had to be real physics. Not a scripted animation that looks like a coaster, an actual numerical simulation where the energy and the forces are computed correctly, so that the game can ask you to do real calculations and check your answer against a real result.

The plan was Velocity Verlet integration, an arc-length track model, signed normal force so I could detect a cart leaving the track, and path-integral friction. No physics engine library, because I wanted to understand and control every term. Three.js for the 3D, loaded from a CDN, and a clean separation between the headless physics, which I could unit-test with no graphics at all, and the rendering on top.

## The first big problem: the game didn't make you do physics

The earliest playable version was a build challenge. Append track pieces until the cart reaches the goal while satisfying a checklist like "has a loop" or "max g under some limit." It worked, it was fun to mess with, but it had a hole I couldn't ignore. None of the objectives actually required a calculation. Any track that physically reached the goal won. A student could pass every level without doing one line of physics.

That bothered me enough to redesign the core idea. I decided to replace the checklist objectives with physics primitives: locked, pre-placed objects that each carry an explicit force law or friction coefficient, paired with a precise end-state target like "arrive at exactly 14 m/s" or "land in this catch zone." The only way to hit a tight target is to read the physics off the object and calculate the rest. That single decision is what turned the project from a toy into something that teaches.

## Building the physics primitives

I designed a set of primitives, each one mapped to a specific AP-C topic. A spring launcher for energy conservation. A friction zone for non-conservative work. A variable force F(s) for the work integral, with three shapes I picked specifically because each has a clean closed-form integral a student can do on paper. A banked curve for circular motion. A precise-radius loop for the critical-speed condition. A launch ramp that hands off to a real projectile phase. And speed gates to sample the cart's speed at a checkpoint.

The implementation was a lot of careful code, and this is where AI assistance earned its keep. I'd specify the physics, the force law, the energy effect, the formula it had to match, and we'd write the TypeScript together and test it against the closed-form answer. The discipline I held to was that no primitive shipped until a unit test confirmed its simulated result matched the textbook formula within about one percent. The variable-force work had to equal F0·L/2 or 2·F0·L/π or 2·F0·L/3 for the three shapes. The friction loss had to equal μmgL. The banked curve had to show near-zero lateral g at the no-slip speed. If the test didn't match the formula, the physics was wrong, full stop.

The key architectural call that made this manageable was gating all the new force code behind a characterization check. A track piece with no physics characterization behaves exactly like the old engine, which meant the original core tests stayed green the whole time. I never had to choose between adding new physics and keeping the old physics correct.

## The track-spline problem

The nastiest bug in the whole project came from the track geometry. The track is a Catmull-Rom spline through control points, and I hit two related failures.

First, sampling. If a dense curve meets a sparse straight, the spline overshoots at the seam and produces a phantom curvature spike, a fake force of hundreds or thousands of g out of nowhere that would stall or destroy the cart. The fix was a rule, not a patch: every piece samples at one shared arc-length spacing, no exceptions, and the solvability tests catch any spike that slips through. I treat that uniform-sampling rule as an invariant now.

Second, loops. A circular loop sampled by the spline has a curvature mismatch at the bottom seam and at the apex. The bottom would read a fake g-spike and stall the cart with friction; the apex would dip and trigger a phantom detach, the cart "falling off" a loop it should have completed. I worked through this one carefully and the fix was to substitute the loop's true design curvature, 1 over the radius, inside the loop span for the normal-force, g-force, and detach math. That keeps the loop physics honest at the entry and at the critical-speed test even though the rendered spline isn't perfect. I know the real long-term fix is a variable-radius clothoid loop, which is how actual coasters avoid bottoming out at 6 g, and I've left that as future work rather than pretend the circular loop is ideal.

## Reframing levels as AP free-response questions

Once the primitives worked, I rebuilt the curriculum around them, and then I made a second, bigger reframe. I decided every level should be an actual AP Physics C free-response question. You read a scenario with given quantities, derive the answers on paper, build the track to match, and the simulation confirms your derivation. The sim is the answer key.

I learned something about my own calibration here, and it's the part of the process I'm most willing to own. My first pass at the FRQs overshot the difficulty badly. Seven or eight parts per question, invented parameters like variable friction and anharmonic springs, derivations that were genuinely past AP-C like a closed-form v(t) with a tanh for quadratic drag. It looked impressive but it wasn't the real exam. I rated it about an 8 out of 10 when my target was a 6.

So I stopped guessing and went to look at actual College Board AP-C Mechanics FRQs from released exams, 2008 through 2021. That research is what fixed it. The real bar is four to five parts per question, exactly one genuine calculus move per FRQ, the scenario stays fixed instead of swapping models mid-question, and quadratic drag stops at "set up the ODE and find terminal velocity" because the closed form is out of scope. I dialed every level back to that standard. The lesson I took from this is that when you're matching an external benchmark, you go read real examples first. Imagining the bar over- or undershoots every time.

## A lesson about testing

I also learned that math correctness and gameplay correctness are not the same thing. At one point I had a round of careful per-level audits that checked every question's math and every prompt, and they all came back clean. Then I ran the levels in an actual browser, dragging the knobs to the derived value and to values just on either side of it, and several levels failed in ways the math audit never caught.

The clearest example was a spring level where the spring stiffness amplified a small change in compression into a large change in speed, by a factor around 28. The win window was real but it was so narrow that the slider step physically couldn't land inside it. There was literally no slider position that won, even though the math was perfectly correct. The fix was to make sure the win window always contains at least four reachable slider steps, by either widening the tolerance or making the step finer.

A related bug came from two different controls for the same value drifting apart. The panel slider and the 3D drag handle had each grown their own snap thresholds, so the 3D handle could only land on values that skipped right over the win window. The fix was to make both controls import the same single source of truth for the step size, so they can never disagree again. After those rounds I added browser-driven testing at the winning value and at the adjacent losing values as a required check for every level.

## Where AI helped and where the calls were mine

To be straight about the collaboration, since the whole project was built with AI assistance and I want that to be clear rather than hidden.

The AI wrote a large share of the TypeScript, helped me debug the spline and the loop issues, and did a lot of the implementation grunt work fast. It was like having a tireless pair-programmer who types quickly and remembers the codebase. I used it the way I'd use a calculator or a fast collaborator: I decided what to compute, and it helped me compute it.

The direction was mine. The choice to make the simulation real physics instead of an animation. The decision to scrap the build-challenge model because it didn't force calculation. The selection of which primitives to build and which AP-C topic each one maps to. The three force shapes, picked for their clean integrals. The reframe to AP free-response. The calibration against real released exams, and the call to pull back the difficulty to the actual exam bar. The testing discipline, that nothing ships until it matches a closed-form formula and passes a browser check. Those were my calls, and they're the spine of the project.

## Where it ended up

The final version is deployed and live on the web. The physics core is unit-tested, every primitive matches its closed-form formula, every level is proven solvable by its own hint through the real simulation pipeline, and the whole test suite passes, well over a hundred tests green. The visual side got a quiet, clean redesign with proper instrument readouts, math rendered in real notation, and live readouts of speed and g-force during a ride, plus a synthesized sound system. The equations render as actual math in the objectives, the hints, and the floating labels on the physics objects in the scene.

What I'm happiest about is that the thing actually does what I set out to do. You can't beat a level by guessing. You have to do the physics, and the simulation, running real numbers through real equations, is what checks your work.
