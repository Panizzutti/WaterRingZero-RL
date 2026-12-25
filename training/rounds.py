"""A compact append-only plot history. The model checkpoint is authoritative."""

import json


def compact(r):
    return [
        r["episode"],
        round(r["seconds"], 3),
        int(r["won"]),
        r["presses"],
        r["landed"],
        r["rings"],
        r["targets"],
        round(r["reward"], 4),
        r.get("losses"),
        r.get("updated"),
    ]


def record(run, r):
    try:
        with (run / "rounds.jsonl").open("a") as f:
            f.write(json.dumps(compact(r), separators=(",", ":")) + "\n")
    except OSError as err:
        print("Plot history unavailable:", err, flush=True)
