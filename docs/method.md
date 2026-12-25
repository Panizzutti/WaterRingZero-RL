# From a button press to a policy update

[WaterRingZero](../README.md) · [Experiments](experiments.md)

## A single physical layout

The [geometry](../src/physics/upright.js) follows the flared walls, raised floor, two outlets and three staggered pegs of a 14-ring tabletop toy. The training task changes only the number of rings. Fifteen is an extra challenge. All lengths are in solver units estimated from the reference images.

The solver advances in 1/180 second steps. Each ring has a three-dimensional center, velocity, orientation and angular velocity. Contacts use the open rim of the ring so a peg can pass through the center. A ring that catches the tip can fall away, land at an angle or settle on other rings.

## Stroke mechanics

A full, fast press lasts 18 ticks. The motor can halve the travel, reduce the speed to 40%, or do both. The refill takes another 18 ticks. The plunger, the animated thumb and the jet share a stroke profile.

For each tick the solver computes

```text
volume change = piston area × change in plunger position
flow rate     = volume change / time step
outlet speed  = flow rate / outlet area
```

A slow full press moves the same volume over a longer interval. It produces a different launch from a fast full press. The [flow field](../src/physics/hydraulics.js) uses the curl of a planar stream function and accounts for the sloped walls and raised floor. The [solver](../src/physics/physics.js) samples flow around each rim to approximate drag and turning forces. Jet gain, entrainment, depth effects and refill response are estimates. This model does not resolve three-dimensional turbulence.

## One decision

1. **Observe.** Project the ring centers onto the front plane. Compare them with the previous observation and encode geometry, recent strokes, stack occupancy and tip clearance. The actor takes 152 values per view. A second view mirrors the tank and swaps the hands.
2. **Preview.** Fork the world and advance 18 ticks for the 100 ms delay. Compare a wait and the available strokes over 54 more ticks. Let the water coast for another 12, 36 or 72 ticks depending on the load. These previews have a smaller contact budget than the actual trajectory.
3. **Choose.** Combine mirrored neural logits, a temperature, a physics bias and an allowed-action mask. When progress stalls the policy can explore more broadly. A full peg rules out a predicted route only when a better alternative preserves progress.
4. **Act.** Apply the chosen stroke after the delay. If the last ring settles during that delay, cancel the stroke and treat the decision as a forced wait.
5. **Observe the outcome.** The [online predictor](../src/control/effects.js) estimates whether each free ring will be threaded after three decision intervals. It learns from the executed action. Its bounded adjustment influences future choices. Predictions never earn reward.

The [controller](../src/continuous.js) normally makes a decision every 400 ms. It may wait longer to resolve a possible clear. Forecasts use full simulated state. The separate experimental RGB detector reads a rendered crop and can miss rings and peg tips, especially in stacks. It has no role in selecting strokes.

## Reward and reset

Each threaded ring earns its share of the secured fraction over half a second. Slipping removes that share immediately. Let S be the sum of those shares. Over a decision interval the [reward](../src/control/objective.js) is

```text
  6 × change in S
− 0.1 × elapsed seconds
− 0.035 × integral of (1 − S) over time
− 0.015 for an executed press
+ 24 for a clear
```

If a ring slips and returns to its former position, the progress terms cancel. The time and stroke costs remain.

A clear requires one continuous second with every ring threaded, or with one final ring stably supported from above by a threaded ring on the same peg. Losing contact restarts the hold. The logs distinguish threaded count from a supported clear.

After a clear the hands pause for 1.15 seconds, then make four quick alternating presses and, if necessary, a fifth. The whole sequence takes 483 ticks. The solver continues through the reset. The trainer excludes these strokes from rewards, action history and optimizer rows.

## What PPO optimizes

The actor uses two 256-unit ReLU layers and nine outputs. The critic uses 192 and 128 tanh units. Each update contains at most 60 decisions. A continuing attempt bootstraps the critic from the next observation. A clear ends the return.

The actor uses up to 20 temporal-difference residuals within that update. Each step back multiplies the weight by 0.995 × 0.90. The critic uses a longer trace with decay 0.95. The eight-second activity strip shows recent events and their raw rewards. It does not show the advantage used by the optimizer.

The [PyTorch update](../training/ppo.py) reuses the masks, temperature and biases from sampling. It checks the original log probabilities against the JavaScript worker before taking a gradient step. A discrepancy above 0.001 stops the update.

The [curriculum](../training/curriculum.py) advances only after 20 completed attempts at the same load. The median must be strictly below 60 + 12 × max(0, rings − 5) seconds. Training continues at 15 rings.
