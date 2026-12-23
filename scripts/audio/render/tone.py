"""How does the pitch end?  tone.py <round dir>  -> <round dir>/tone.json {utterance: [fall, slope, last, pitch]}   (single utterances)

A word on its own should come down at the end like a dictionary recording; the model often says it like a question.
fall: semitones from the highest point to the end of the voicing; slope: change per tenth of a second over the last 0.12 s; last:
where it ends, in semitones from the voice's usual pitch; pitch: the median, in Hz. Only frames count where two pitch trackers agree and the voice is not
just noise: creaky or whispered endings gave either of them alone wild values, other ones each time."""
import json, os, sys, multiprocessing as mp
import numpy as np, soundfile as sf, librosa
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import accent as A
from audio_out import levels


def tone(path):
    try: y, sr = sf.read(path, dtype='float32')
    except Exception: return None
    if len(y) < sr * .1: return None
    y = np.pad(y, int(.1 * sr)); f0, t = A.f0_track(y, sr); db = levels(y, sr)
    q, flag, _ = librosa.pyin(librosa.resample(y, orig_sr=sr, target_sr=16000), fmin=60, fmax=600, sr=16000, frame_length=1024, hop_length=80, fill_na=0.0)
    i = np.clip(np.round(t / .005).astype(int), 0, len(q) - 1); j = np.clip(np.round((t - .01) / .005).astype(int), 0, len(db) - 1); q, flag = q[i], flag[i]
    d = 12 * np.log2(np.maximum(f0, 1) / np.maximum(q, 1)); d -= 12 * np.round(d / 12)                       # an octave apart is agreement too
    idx = np.where((f0 > 0) & (q > 0) & flag & (db[j] > db.max() - 28) & (np.abs(d) < 1.5))[0]
    if len(idx) < 8: return None
    idx = np.concatenate([r for r in np.split(idx, np.where(np.diff(idx) > 2)[0] + 1) if len(r) >= 6] or [idx])      # not a few frames on their own
    z, T = 12 * np.log2(q[idx]), t[idx]; last = float(np.median(z[T > T[-1] - .05])); w = T > T[-1] - .12
    slope = float(np.polyfit(T[w], z[w], 1)[0] * .1) if w.sum() > 5 else 0.0
    return round(float(np.percentile(z, 95)) - last, 1), round(slope, 1), round(last, 1), round(float(np.median(z)), 1)


if __name__ == '__main__':
    d = sys.argv[1]; U = [u for u in json.load(open(f'{d}/utterances.json', encoding='utf8')) if u['mode'] in ('word', 'line') and len(u['parts']) == 1]
    with mp.Pool(min(44, max(2, os.cpu_count() - 4))) as p: R = p.map(tone, [f"{d}/wav/{u['id']}.wav" for u in U], chunksize=8)
    who = lambda u: (u['lang'], u['voice']); usual = {v: float(np.median([r[3] for u, r in zip(U, R) if r and who(u) == v] or [0])) for v in {who(u) for u in U}}
    json.dump({u['id']: [r[0], r[1], round(r[2] - usual[who(u)], 1), round(2 ** (r[3] / 12), 1)] for u, r in zip(U, R) if r}, open(f'{d}/tone.json', 'w')); print(sum(r is not None for r in R), 'of', len(U), 'measured')
