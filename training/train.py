"""One continuous simulation with optional real-time frame output."""

import argparse
import fcntl
import json
import os
import subprocess
import time
from pathlib import Path

import numpy as np
import torch
from torch import nn

from .curriculum import configure, record_finish
from .ppo import dump, export, update
from .rounds import record


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--fast", action="store_true", help="Skip wall-clock pacing and the frame feed"
    )
    parser.add_argument(
        "--updates", type=int, help="Stop after this many additional updates"
    )
    parser.add_argument(
        "--run", type=Path, default=Path("run"), help="Checkpoint directory"
    )
    args = parser.parse_args()
    if args.updates is not None and args.updates < 1:
        parser.error("updates must be positive")
    root = Path(__file__).resolve().parents[1]
    run = args.run.resolve()
    tmp = run / "frames"
    tmp.mkdir(exist_ok=True, parents=True)
    with (run / "lock").open("w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        train(args, root, run, tmp)


def train(args, root, run, tmp):
    torch.set_num_threads(2)
    torch.manual_seed(772)
    source = dict(seedOffset=200000, version=1)
    actor = nn.Sequential(
        nn.Linear(152, 256),
        nn.ReLU(),
        nn.Linear(256, 256),
        nn.ReLU(),
        nn.Linear(256, 9),
    )
    critic = nn.Sequential(
        nn.Linear(152, 192),
        nn.Tanh(),
        nn.Linear(192, 128),
        nn.Tanh(),
        nn.Linear(128, 1),
    )
    opt = torch.optim.Adam(
        [
            dict(params=actor.parameters(), lr=3e-5),
            dict(params=critic.parameters(), lr=2e-4),
        ],
        eps=1e-5,
    )
    state = dict(source=source, episodes=0, wins=0, history=[], started=time.time())
    checkpoint = run / "state.pt"
    world = None
    if checkpoint.exists():
        saved = torch.load(checkpoint, map_location="cpu", weights_only=True)
        state = saved["state"]
        world = saved.get("world")
        if source != state["source"]:
            raise RuntimeError("Source mismatch")
        actor.load_state_dict(saved["actor"])
        critic.load_state_dict(saved["critic"])
        opt.load_state_dict(saved["opt"])
        torch.set_rng_state(saved["rng"])

    def persist():
        file = run / "next.pt"
        with file.open("wb") as f:
            torch.save(
                dict(
                    state=state,
                    world=world,
                    actor=actor.state_dict(),
                    critic=critic.state_dict(),
                    opt=opt.state_dict(),
                    rng=torch.get_rng_state(),
                ),
                f,
            )
            f.flush()
            os.fsync(f.fileno())
        if checkpoint.exists():
            link = run / "prev.tmp"
            link.unlink(missing_ok=True)
            os.link(checkpoint, link)
            link.replace(run / "previous.pt")
        file.replace(checkpoint)
        fd = os.open(run, os.O_DIRECTORY)
        try:
            os.fsync(fd)
        finally:
            os.close(fd)
        dump(run / "status.json", state)

    state.update(
        actorWindow=20, actorTrace=0.9, continuous=True, holdSeconds=1, continuousFrom=1
    )
    configure(state)
    stop = state["episodes"] + args.updates if args.updates else None
    dump(run / "status.json", state)
    print(
        "Resuming at",
        state["episodes"],
        "completed PPO updates · rings:",
        state.get("curriculumRings", 10),
        flush=True,
    )
    worker = subprocess.Popen(
        ["node", str(root / "src" / "worker.js")],
        text=True,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
    )
    try:
        resume = world
        while True:
            n = state["episodes"]
            index = (source["seedOffset"] + n) % 1_000_000
            export(tmp / "actor.bin", actor)
            req = dict(
                resume=resume,
                index=index,
                episode=n + 1,
                rows=str(tmp / "rows"),
                actor=str(tmp / "actor.bin"),
                rings=state.get("curriculumRings"),
                frame=None if args.fast else str(tmp / "frame.json"),
            )
            worker.stdin.write(json.dumps(req) + "\n")
            worker.stdin.flush()
            resume = None
            output = json.loads(worker.stdout.readline())
            result = output["summary"]
            world = output["session"]
            bootstrap = output["bootstrap"]
            rows = np.fromfile(tmp / "rows", "<f4").reshape(-1, 309)
            controls = torch.tensor(output["controls"], dtype=torch.float32)
            if (
                controls.shape != (len(rows), 10)
                or not torch.isfinite(controls).all()
                or (controls[:, 0] < 1).any()
            ):
                raise RuntimeError("Invalid policy guidance")
            if (
                not 1 <= len(rows) <= 60
                or not np.isfinite(rows).all()
                or rows[-1, -1] != int(result["won"])
                or rows[:-1, -1].sum() != 0
                or result["index"] != index
                or result["seed"] != world["seed"]
                or (
                    not result["won"]
                    and (len(bootstrap) != 304 or not np.isfinite(bootstrap).all())
                )
            ):
                raise RuntimeError("Invalid continuous rollout")
            before = torch.cat([p.detach().flatten() for p in actor.parameters()])
            audit = {}
            parity = update(
                torch.from_numpy(rows),
                actor,
                critic,
                opt,
                controls=controls,
                audit=audit,
                bootstrap=None
                if bootstrap is None
                else torch.tensor(bootstrap, dtype=torch.float32),
                actor_window=state.get("actorWindow"),
                actor_trace=state.get("actorTrace", 0.8),
                final_live=result.get("finalDecisionLive", True),
            )
            change = (
                (torch.cat([p.detach().flatten() for p in actor.parameters()]) - before)
                .norm()
                .item()
            )
            if not np.isfinite(change) or not np.isfinite(parity):
                raise RuntimeError("Invalid update")
            result.update(
                **audit,
                episode=n + 1,
                updated=time.time(),
                parity=parity,
                weightDelta=change,
                decisions=len(rows),
                reward=float(rows[:, 307].sum()),
            )
            state.update(
                episodes=n + 1,
                wins=state["wins"] + int(result["won"]),
                updated=result["updated"],
            )
            record_finish(state, result)
            state["history"] = (state["history"] + [result])[-100:]
            persist()
            export(run / "actor.bin", actor)
            record(run, result)
            print(
                f"Update {n + 1} | attempt {result['cycle']} | {result['landed']}/{result['rings']} rings | {result['seconds']:.1f} s | {result['presses']} presses | {result['trainable']}/{len(rows)} choices",
                flush=True,
            )
            if stop is not None and n + 1 >= stop:
                break

    finally:
        worker.stdin.close()
        worker.wait(timeout=5)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("Stopped. Resume from the last complete update.")
