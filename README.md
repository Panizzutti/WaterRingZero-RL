# WaterRingZero

**Can a robot land the last ring without knocking the others off?** Two buttons control the entire tank. Every press sends water through a jet, lifts loose rings and risks undoing a stack.

![A simulated robot depresses the left plunger while rings move between three pegs](docs/images/robot.jpg)

[Run the demo](#run-the-demo) · [Train a policy](#train-a-policy) · [Inside the simulator](docs/method.md) · [Experiments](docs/experiments.md)

WaterRingZero reconstructs a tabletop water game from photographs and video. A custom **180 Hz** solver drives the rings, pump strokes and hand motion. A controller combines short physics forecasts with a neural policy trained by **Proximal Policy Optimization (PPO)**. The browser renders the same trajectory the controller plays.

## Run the demo

With **Node.js 22+** and npm installed, run these commands. The viewer assets are included.

```sh
git clone https://github.com/Panizzutti/WaterRingZero-RL.git
cd WaterRingZero-RL
npm start
```

Open [the 3D dashboard](http://127.0.0.1:8080/?view=3d) in a WebGL 2 browser. The [lightweight view](http://127.0.0.1:8080/) works without WebGL. Use **Camera only** for a clean shot or **Broadcast** for the score overlay. Stop with Ctrl+C.

The demo plays ten rings. It uses a physics forecast and updates a small predictor as it plays. The neural policy contributes zero logits in this mode, so you can watch the planner work before training anything.

![Ten-ring demo showing the tank, recent pump strokes and a history of rings on pegs](docs/images/dashboard.jpg)

Each bar records a pump stroke. The row tells you which hand moved, the height shows travel and the texture distinguishes slow strokes. The markers below show when rings landed or slipped. The drops in the chart include the robot resetting the board after a clear.

## What makes the last ring hard?

Suppose the left peg is full and the last loose ring sits above the left jet. Disabling that button would strand the ring. Instead, the controller tests different strokes, estimates where each one sends the ring and checks the space above all three stacks. It can still use the left jet to send the ring across the tank.

| Part | How it works |
| --- | --- |
| [Pumps and rings](src/physics/physics.js) | Plunger motion sets displaced volume. Outlet area sets jet speed. Rings can tumble, collide, stack and slip. |
| [Action selection](src/control/forecast.js) | Compare waiting with eight strokes spanning side, depth and speed. Preview how each choice affects the loose rings and existing stacks. |
| [Learning](training/ppo.py) | Combine mirrored observations, preserve the action constraints used during play and give recent decisions more credit. |
| [Scoring](src/control/objective.js) | Reward stable progress. Losing a ring reverses its credit. Time and extra presses cost points. |
| [Rendering](src/viewer/scene/camera.js) | A fixed virtual camera follows the simulation, with articulated hands, a moving air pocket and light passing through the tank. |

## Train a policy

Training begins with **one ring** and works toward **15 on the same three pegs**. To advance, the median of the last 20 completed attempts at the current load must beat the target. An attempt can span many optimizer updates.

| Rings | 1–5 | 6 | 7 | 10 | 15 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Target | 1:00 | 1:12 | 1:24 | 2:00 | 3:00 |

Stop the demo first. Use Python 3.12 on Linux, macOS or WSL with Node available in the same shell. From the repository root, start the trainer in one terminal.

```sh
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python -m training.train
```

In a second terminal, run `npm run watch` from the repository root. Open the dashboard, [wide broadcast](http://127.0.0.1:8080/?view=3d&broadcast=wide) or [vertical broadcast](http://127.0.0.1:8080/?view=3d&broadcast=vertical). Closing the viewer leaves training running. Restart the trainer with the same command to resume the last saved update.

<p align="center">
  <a href="docs/images/wide.jpg"><img src="docs/images/wide.jpg" width="73%" alt="Wide broadcast with a completed three-ring stack and recent actions"></a>
  <a href="docs/images/vertical.jpg"><img src="docs/images/vertical.jpg" width="23%" alt="Vertical broadcast during the three-ring stage"></a>
</p>

These frames come from the same three-ring attempt. The first two stages ran in accelerated mode. Stage wall time measures elapsed time, while the attempt clock measures simulated time.

## Test it

```sh
npm test
npm run measure
python -m unittest discover -s tests -v
```

One detail you can check yourself is how quickly a full stroke launches a ring. In a 30 fps reference clip, one ring crossed most of the water column in about four frames. Over ten simulated starts per side, the median fastest crossing took **142 ms on the left** and **139 ms on the right**. [Reproduce the measurement and compare frozen policies](docs/experiments.md).

The controller uses simulated positions and stack measurements. The water model approximates circulation, and transfer to a physical robot remains untested. The [method notes](docs/method.md) explain the assumptions, including how the last ring counts and which actions enter training.

[Third-party assets](docs/assets.md)
