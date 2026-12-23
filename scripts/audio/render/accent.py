"""Does a recorded Japanese word have the Tokyo pitch accent it should have?

The word is split into its morae (they take about the same time), the pitch of each is measured, and the shapes the word could
have are fitted: accent 1 = high, then low; accent n = low, high up to mora n, then low; accent 0 = low, then high to the end.
A bare word cannot show the difference between 0 and "falls after the last mora", so those count as the same.
"""
import numpy as np, pyworld, librosa

SMALL = set('ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ')


def morae(kana):
    out = []
    for c in kana:
        if c in SMALL and out: out[-1] += c
        elif c not in '。、？！!?…・ ': out.append(c)
    return out


def f0_track(y, sr):
    y16 = librosa.resample(np.asarray(y, 'f4'), orig_sr=sr, target_sr=16000).astype(np.float64)
    f0, t = pyworld.harvest(y16, 16000, f0_floor=65, f0_ceil=520, frame_period=5)
    return f0, t


def contour(y, sr, n, s, e, track=None):
    """median pitch (semitones, 0 = the word's median) of each of n equal parts of [s, e]; nan where unvoiced"""
    f0, t = track or f0_track(y, sr); v = (f0 > 0) & (t >= s) & (t <= e)
    if v.sum() < 6: return np.full(n, np.nan)
    st = np.full(len(f0), np.nan); st[v] = 12 * np.log2(f0[v] / np.median(f0[v])); st[np.abs(st) > 14] = np.nan
    edges = np.linspace(s, e, n + 1); out = []
    for i in range(n):
        a, b = edges[i], edges[i + 1]; k = (t >= a + (b - a) * .25) & (t <= b)     # the first quarter is mostly the consonant
        x = st[k & ~np.isnan(st)]; out.append(np.median(x) if len(x) >= 3 else np.nan)
    return np.array(out)


ROW = {c: v for v, row in {'a': 'あかさたなはまやらわがざだばぱゃぁゎ', 'i': 'いきしちにひみりぎじぢびぴぃ', 'u': 'うくすつぬふむゆるぐずづぶぷゅぅ', 'e': 'えけせてねへめれげぜでべぺぇ', 'o': 'おこそとのほもよろをごぞどぼぽょぉ'}.items() for c in row}


def special(M):
    """for each mora: is it one that cannot carry the accent (ん, っ, a long vowel's second half, the い of あい・おい)?"""
    h = [''.join(chr(ord(c) - 96) if 'ァ' <= c <= 'ヶ' else c for c in m) for m in M]; out = [False]
    for a, b in zip(h, h[1:]):
        v = ROW.get(a[-1]) or (prev_v if a == 'ー' else None); prev_v = v
        out.append(b in ('ん', 'っ', 'ー') or (b == 'あ' and v == 'a') or (b == 'い' and v in ('a', 'i', 'e', 'o')) or (b == 'う' and v in ('u', 'o')) or (b == 'え' and v == 'e') or (b == 'お' and v == 'o'))
    return out


def carry(a, sp):
    """an accent on a special mora belongs to the mora before it"""
    while a > 1 and sp[a - 1]: a -= 1
    return a


def shapes(n, a, sp):
    """pitch levels (0 low .. 1 high) of the morae for accent a; several, because special morae and the first mora vary"""
    base = [1.0] + [0.0] * (n - 1) if a == 1 else [0.0] + [1.0 if a == 0 or i < a else 0.0 for i in range(1, n)]
    out = [base]
    if a and a < n:                                    # the fall is not a step: the next mora may still be on its way down
        for w in ((.5, .9) if sp[a] else (.35, .7, 1.0) if a == 1 else (.35,)): b = list(base); b[a] = w; out.append(b)          # after a first-mora accent the peak itself often comes late
    if a != 1 and n > 1:                               # とうきょう, せんせい … start nearly high; elsewhere the rise can be small
        for w in ((.5, .9) if sp[1] else (.4,)): out += [[w] + b[1:] for b in out[:3]]
    return [np.array(b) for b in out]


def fit(c, sp):
    """-> {accent: squared error} over the accents this word could have (0 = no fall)"""
    n = len(c); ok = ~np.isnan(c); res = {}
    if n < 2 or ok.sum() < 2: return res
    x = np.arange(n)[ok]
    for a in range(0, n):
        if a > 1 and sp[a - 1]: continue
        best = np.inf
        for T in shapes(n, a, sp):
            for fall in (0, .4, .8, 1.2):              # pitch drifts down through any phrase
                z = c[ok] + fall * x
                for g in ((2, 3, 4.5, 6, 8) if a == 0 else (3.5, 5, 6.5, 8, 10, 13)):
                    r = z - g * T[ok]; best = min(best, float(((r - r.mean()) ** 2).mean()))
            if a == 0 and ok[-1]:                      # a flat word still sinks a little on its last mora when it ends a sentence
                z = c.copy(); z[-1] += min(4.0, max(0.0, np.nanmax(c[:-1]) - c[-1]))
                for g in (2, 3, 4.5, 6, 8): r = (z - g * T)[ok]; best = min(best, float(((r - r.mean()) ** 2).mean()) + .15)
        res[a] = best
    return res


def judge(c, want, M):
    """-> ('ok' | 'wrong' | 'unclear', best accent, margin). want: accepted accents (mora before the fall, 0 = none)."""
    n = len(c); sp = special(M); r = fit(np.asarray(c, dtype=float), sp)
    want = {0 if carry(w, sp) >= n and not sp[-1] or w == 0 else carry(w, sp) for w in ([want] if isinstance(want, int) else want)}
    if n < 2: return 'ok', None, 0.0
    if not r: return 'unclear', None, 0.0
    best = min(r, key=r.get); w = min(r.get(k, np.inf) for k in want); m = min([v for k, v in r.items() if k not in want] or [np.inf]) - w
    return ('ok' if best in want else 'unclear' if m > -.8 else 'wrong'), best, float(min(m, 99))
