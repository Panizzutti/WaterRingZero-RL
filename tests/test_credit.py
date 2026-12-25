import unittest

import torch

from training.ppo import action_credit


class TestCredit(unittest.TestCase):
    def test_credit(self):
        for width, decay in [(6, 0.8), (20, 0.9)]:
            r = torch.zeros(width + 7)
            done = torch.zeros_like(r)
            done[-1] = 1
            r[-1] = 10
            a = action_credit(r, done, width, decay=decay)
            assert torch.equal(a[:7], torch.zeros(7)) and torch.all(a[7:] > 0)
            assert torch.allclose(
                a[7:],
                10 * torch.tensor(0.995 * decay) ** torch.arange(width - 1, -1, -1),
            )
            done[-3] = 1
            assert torch.all(action_credit(r, done, width, decay=decay)[:-2] == 0)
            print(width, "decisions, oldest relative weight", float(a[7] / a[-1]))
