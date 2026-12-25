"""One recorded attempt per stable finish. Never count PPO chunks as finishes."""

import statistics


def target(rings):
    return 60 + 12 * max(0, rings - 5)


def configure(s):
    s.setdefault("curriculumFrom", s["episodes"] + 1)
    s.setdefault("curriculumStageFrom", s["episodes"] + 1)
    s.setdefault("curriculumRings", 1)
    s.setdefault("curriculumStages", [])
    s.setdefault("curriculumClears", [])
    s.update(
        curriculumMaxRings=15,
        curriculumWindow=20,
        curriculumStepSeconds=12,
        curriculumTargetSeconds=target(s["curriculumRings"]),
        holdSeconds=1,
    )
    s.pop("curriculumMeanSeconds", None)
    s["curriculumMedianSeconds"] = (
        statistics.median(s["curriculumClears"])
        if len(s["curriculumClears"]) == 20
        else None
    )
    s.setdefault("curriculumStartedAt", s["started"])


def record_finish(s, r):
    n = s["curriculumRings"]
    if not r["won"] or r["rings"] != n:
        return
    times = s["curriculumClears"] = (s["curriculumClears"] + [r["seconds"]])[-20:]
    if len(times) < 20:
        return
    m = s["curriculumMedianSeconds"] = statistics.median(times)
    if m >= s["curriculumTargetSeconds"] or len(s["curriculumStages"]) >= n:
        return
    s["curriculumStages"].append(
        dict(
            rings=n,
            fromEpisode=s["curriculumStageFrom"],
            clearedEpisode=r["episode"],
            criterion="median",
            medianSeconds=m,
            targetSeconds=target(n),
            durationSeconds=round(r["updated"] - s["curriculumStartedAt"]),
            clears=times,
        )
    )
    print(f"Stage {n} complete, median {m:.3f}s", flush=True)
    if n == s["curriculumMaxRings"]:
        return
    s.update(
        curriculumRings=n + 1,
        curriculumTargetSeconds=target(n + 1),
        curriculumClears=[],
        curriculumMedianSeconds=None,
        curriculumStageFrom=r["episode"] + 1,
        curriculumStartedAt=r["updated"],
    )
