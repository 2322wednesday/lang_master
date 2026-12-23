"""Cut an utterance that says several words one after another ("か。き。く。") into the words, at its longest pauses."""
import numpy as np
from audio_out import levels, speech_span


def cut(y, sr, n, floor=36, min_gap=.12, margin=1.25):
    """-> [(start, end) in seconds] for n words, or None when the pauses do not separate them clearly.
    The n-1 longest pauses are the borders; each must be clearly longer than any pause left inside a word (the stop in がっこう)."""
    s, e = speech_span(y, sr)
    if n == 1: return [(s, e)]
    db = levels(y, sr); quiet = db < db.max() - floor
    gaps, a = [], None
    for i, q in enumerate(quiet):
        t = i * .005
        if q and a is None: a = t
        if not q and a is not None:
            if a > s and t < e: gaps.append((a + .02, t))
            a = None
    gaps.sort(key=lambda g: g[0] - g[1])
    if len(gaps) < n - 1: return None
    border, inside = sorted(gaps[:n - 1]), gaps[n - 1:]
    short = min(b - a for a, b in border)
    if short < min_gap or (inside and inside[0][1] - inside[0][0] > .09 and short < margin * (inside[0][1] - inside[0][0])): return None
    out, t = [], s
    for a, b in border: out.append((t, a)); t = b
    out.append((t, e))
    return out if min(b - a for a, b in out) > .07 else None
