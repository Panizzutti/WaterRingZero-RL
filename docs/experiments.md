# Reproducible checks

[WaterRingZero](../README.md) · [How it works](method.md)

Run these commands from the repository root. The simulation checks use Node.js alone. The optimizer checks use the Python environment described in the README.

## How fast does a ring rise?

```sh
npm run measure
```

[The measurement script](../tools/rise.mjs) settles ten rings for two seconds, copies the world and applies one full fast stroke on each side independently. It watches for 1.6 seconds and measures the time between the last sample below 10% and the first sample above 90% of tank height. It reports the fastest crossing in each trial and the median of those crossing times.

| Pump | Trials with a crossing | Fastest | Median of trial bests |
| --- | ---: | ---: | ---: |
| Left | 10/10 | 128 ms | 142 ms |
| Right | 10/10 | 133 ms | 139 ms |

The reference is one visible launch spanning roughly four frames at 30 fps, about 133 ms. A single frame is about 33 ms. The times are close at that resolution. A claim about physical accuracy would also need repeated measurements of lateral spread, return currents, ring orientation and the response to different strokes.

## Does the optimizer update the intended action?

```sh
npm test
python -m unittest discover -s tests -v
```

The [simulation checks](../tests/) exercise pump refill, ring contact, corner escapes, the two hand positions, clearance on full pegs, scoring and reset exclusion. The Python suite checks both signs of an advantage, credit cutoff, the stage threshold and a full checkpoint round trip in two independent trainer processes.

The trainer logs updates separately from completed attempts. Use these fields in the latest entry of `run/status.json` under `history` to investigate learning.

| Field | What it tells you |
| --- | --- |
| `trainable` / `decisions` | How often the controller had more than one legal choice. |
| `parity` | Largest absolute difference between the sampled and reconstructed log probability. |
| `probabilityShift` | Mean absolute change in selected-action probability on trainable rows. |
| `effects.brier` and `effects.baseline` | Squared prediction error for the ring predictor and a running frequency baseline. Lower is better. |
| `threaded`, `stackClear`, `losses` | Rings physically on pegs, a supported finish and slips in the current update. |

A nonzero weight change only establishes that optimization ran. A controller can also improve its immediate score through the physics preview alone.

## Compare two policies on the same starts

Use a fresh output directory for this experiment. Fast mode removes wall-clock pacing and frame output while keeping the physics step and simulated decision delay unchanged.

```sh
python -m training.train --run test-run --fast --updates 2
cp test-run/actor.bin test-run/early.bin
python -m training.train --run test-run --fast --updates 40
node tools/check-frozen.mjs test-run/early.bin test-run/actor.bin 8 20
```

The [comparison](../tools/check-frozen.mjs) runs both actors on eight paired ten-ring starts for up to 20 decisions each. Each pair shares its initial state and action sampling seed. The actor weights stay frozen. Both sides use the same forecast rules and start each test with a fresh online predictor.

This small experiment checks the evaluation path. It can easily end before either actor clears the board. Compare rings retained, presses and slips first. For stronger evidence of learning, increase the number of seeds and the decision budget, report the fraction cleared within budget, and compare time and press count on pairs where both finish. Keep the ring count fixed. Moving to a harder stage changes the task.

## Files created locally

Training writes `run/state.pt`, the prior checkpoint, a portable actor export, chart history and the current frame buffer. The demo uses `demo-run/` and starts over on each launch. The viewer reads the default training directory when launched with `npm run watch`. The two servers use the same default port, so stop the demo before starting the training viewer.
