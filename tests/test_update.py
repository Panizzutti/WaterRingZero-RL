"""Check the real PPO path on an isolated, known-sign advantage."""

import unittest

import torch
from torch import nn

from training.ppo import distribution, update


class TestUpdate(unittest.TestCase):
    def test_update(self):
        for sign in (-1, 1):
            actor = nn.Linear(152, 9)
            critic = nn.Linear(152, 1)
            for p in [*actor.parameters(), *critic.parameters()]:
                p.data.zero_()
            opt = torch.optim.Adam([*actor.parameters(), *critic.parameters()], lr=3e-5)
            row = torch.zeros(1, 309)
            row[0, 304:] = torch.tensor(
                [511, 7, -torch.log(torch.tensor(9.0)), sign, 1]
            )
            controls = torch.tensor([[1.0] + 9 * [0.0]])
            audit = {}
            update(
                row, actor, critic, opt, actor_window=20, controls=controls, audit=audit
            )
            p = distribution(
                actor, row[:, :304].view(1, 2, 152), row[:, 304].long(), controls
            )
            assert sign * (p.probs[0, 7].item() - 1 / 9) > 0
            assert audit["surrogateGain"] > 0 and audit["trainable"] == 1
            print(
                "Advantage",
                sign,
                "change for half slow left",
                p.probs[0, 7].item() - 1 / 9,
            )
