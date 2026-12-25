import unittest

from training.curriculum import configure, record_finish, target


class TestCurriculum(unittest.TestCase):
    def test_curriculum(self):
        assert [target(i) for i in [5, 6, 7, 15]] == [60, 72, 84, 180]
        s = dict(episodes=0, started=10)
        configure(s)

        def result(t, won=True):
            s["episodes"] += 1
            record_finish(
                s,
                dict(
                    episode=s["episodes"],
                    rings=s["curriculumRings"],
                    seconds=t,
                    updated=10 + s["episodes"] * 24,
                    won=won,
                ),
            )

        for n in range(1, 16):
            assert s["curriculumRings"] == n
            for i in range(10):
                result(target(n) + 1)
                result(0, False)
                result(target(n) - 1)
            assert s["curriculumMedianSeconds"] == target(n)
            assert s["curriculumRings"] == n
            result(target(n) - 2)
            assert s["curriculumStages"][-1]["durationSeconds"] == 31 * 24
        assert s["curriculumRings"] == 15
        result(1)
        assert len(s["curriculumStages"]) == 15
        print(
            "PASS strict rolling median, completed attempts, durations and final stage"
        )
