"""One real update in each process, including the JS/PyTorch probability check."""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


class TestResume(unittest.TestCase):
    def test_checkpoint_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp:
            run = Path(tmp)
            for n in (1, 2):
                subprocess.run(
                    [
                        sys.executable,
                        "-m",
                        "training.train",
                        "--run",
                        tmp,
                        "--fast",
                        "--updates",
                        "1",
                    ],
                    check=True,
                )
                state = json.loads((run / "status.json").read_text())
                self.assertEqual(state["episodes"], n)
                latest = state["history"][-1]
                self.assertLessEqual(latest["parity"], 0.001)
                self.assertGreater(latest["trainable"], 0)
                self.assertGreater(latest["weightDelta"], 0)
            self.assertTrue((run / "previous.pt").exists())
            self.assertEqual(len((run / "rounds.jsonl").read_text().splitlines()), 2)
