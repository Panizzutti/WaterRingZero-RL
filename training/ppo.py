"""PPO with mirrored observations and recorded action masks."""

import json

import numpy as np
import torch
from torch import nn
from torch.distributions import Categorical

D = 152


def atomic(path, write):
    tmp = path.with_suffix(path.suffix + ".tmp")
    write(tmp)
    tmp.replace(path)


def dump(path, obj):
    atomic(
        path, lambda p: p.write_text(json.dumps(obj, indent=2, allow_nan=False) + "\n")
    )


def export(path, net):
    array = np.concatenate([p.detach().numpy().ravel() for p in net.parameters()])
    if not np.isfinite(array).all():
        raise ValueError("Non-finite network weights")
    atomic(path, lambda p: array.astype("<f4").tofile(p))


def distribution(actor, x, mask, controls=None):
    raw = actor(x)
    width = raw.size(-1)
    raw = raw.view(-1, 2, width)
    mirror = [0, 2, 1, 4, 3, 6, 5, 8, 7][:width]
    logits = (raw[:, 0] + raw[:, 1, mirror]) * 0.5
    if controls is not None:
        # Keep each rollout's temperature and physics prior fixed across PPO epochs.
        prior = torch.nn.functional.pad(
            controls[:, 1:], (0, width + 1 - controls.size(1))
        )
        logits = logits / controls[:, :1] + prior
    allowed = (mask[:, None] & (1 << torch.arange(width))) != 0
    return Categorical(logits=logits.masked_fill(~allowed, -torch.inf))


def action_credit(residual, done, decisions, gamma=0.995, decay=0.80):
    """Finite GAE trace, cut off at either the horizon or an episode boundary."""
    credit = residual.clone()
    term = residual
    for _ in range(1, min(decisions, len(residual))):
        term = torch.cat((term[1:], term.new_zeros(1))) * (1 - done) * (gamma * decay)
        credit += term
    return credit


def update(
    data,
    actor,
    critic,
    opt,
    *,
    actor_window=None,
    final_live=True,
    bootstrap=None,
    controls=None,
    actor_trace=0.80,
    audit=None,
):
    x = data[:, :304].reshape(-1, 2, D)
    mask, actions = data[:, 304].long(), data[:, 305].long()
    oldlog, reward, done = data[:, 306:].T
    with torch.no_grad():
        parity = (
            (distribution(actor, x, mask, controls).log_prob(actions) - oldlog)
            .abs()
            .max()
            .item()
        )
        if parity > 0.001:
            raise RuntimeError(f"Torch/JS policy mismatch {parity}")
        values = critic(x).mean(1).flatten()
        gamma = 0.995 if actor_window else 0.99
        next_values = torch.roll(values, -1)
        if not done[-1]:
            if bootstrap is None:
                raise ValueError("Missing next observation for continuing rollout")
            next_values[-1] = critic(bootstrap.reshape(2, D)).mean()
        residual = reward + gamma * next_values * (1 - done) - values
        # The value function keeps its long trace, even with short policy credit.
        delta = residual.numpy().copy()
        terminal = done.numpy()
        a = 0.0
        for i in reversed(range(len(delta))):
            a = float(delta[i]) + (0.0 if terminal[i] else gamma * 0.95 * a)
            delta[i] = a
        adv = torch.from_numpy(delta)
        returns = values + adv
        if actor_window is None:
            adv = (adv - adv.mean()) / (adv.std() + 1e-6)
        else:
            adv = action_credit(residual, done, actor_window, decay=actor_trace)
            # If the game ended during motor latency the last choice had no effect.
            if not final_live:
                adv[-1] = 0
            # RMS scaling preserves zero credit outside the trace.
            adv = adv / (adv.square().mean().sqrt() + 1e-6)

    def finish():
        if audit is not None:
            with torch.no_grad():
                logp = distribution(actor, x, mask, controls).log_prob(actions)
                live = (mask & (mask - 1)) != 0
                if not final_live:
                    live[-1] = False
                # A within-batch optimization check, not a held-out win rate.
                gain = ((logp - oldlog).exp() - 1) * adv
                audit.update(
                    trainable=int(live.sum()),
                    surrogateGain=float(gain[live].mean()) if live.any() else None,
                    probabilityShift=float(
                        (logp.exp() - oldlog.exp()).abs()[live].mean()
                    )
                    if live.any()
                    else None,
                )
        return parity

    for _ in range(4):
        for k in torch.randperm(len(x)).split(512):
            policy = distribution(
                actor, x[k], mask[k], None if controls is None else controls[k]
            )
            logratio = policy.log_prob(actions[k]) - oldlog[k]
            ratio = logratio.exp()
            if (ratio - 1 - logratio).mean().item() > 0.025:
                return finish()
            objective = torch.min(ratio * adv[k], ratio.clamp(0.8, 1.2) * adv[k]).mean()
            v = critic(x[k]).mean(1).flatten()
            loss = (
                -objective
                - 0.008
                * (policy.entropy() * (k != len(x) - 1 if not final_live else 1)).mean()
                + 0.5 * (v - returns[k]).square().mean()
            )
            opt.zero_grad()
            loss.backward()
            for model in [actor, critic]:
                nn.utils.clip_grad_norm_(
                    model.parameters(), 0.5, error_if_nonfinite=True
                )
            opt.step()
    return finish()
