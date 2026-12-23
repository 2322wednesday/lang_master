"""Pitch accent of Japanese sentences.  check_accent.py <round dir>  -> <round dir>/accent.json {utterance: [[morae, accent, verdict, got, kana], …]}

The dictionary engine (OpenJTalk) says where the accent phrases of the sentence begin and after which mora each of them falls. A
phoneme recognizer is made to line up the sentence with the sound, so that the pitch of every mora can be measured; accent.judge()
then compares each phrase with its accent, as for single words. The dictionary is not always right and people vary, so pick.py only
uses this to prefer one take over another.
"""
import json, os, re, sys, multiprocessing as mp
import numpy as np, soundfile as sf
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import accent as A
from kana_norm import PUNCT

# phrases that people say in more than one way, or that the dictionary engine gets wrong (None: do not judge)
ALSO = {'サヨーナラ': [4], 'ソーデス': [1], 'ソーデスネ': [1], 'コンバンワ': [0], 'オツカレサマ': [0]}
NOT = re.compile('エン(デス)?$')                      # 三千円: the engine makes every price flat
SMALL = 'ァィゥェォャュョヮ'; NET = 'facebook/wav2vec2-lv-60-espeak-cv-ft'
VOWEL = {'a': 'a', 'i': 'i', 'u': 'ɯ', 'e': 'e', 'o': 'o'}
ROWS = {'': 'アイウエオ', 'k': 'カキクケコ', 'ɡ': 'ガギグゲゴ', 's': 'サ スセソ', 'z': 'ザ ズゼゾ', 't': 'タ  テト', 'd': 'ダ  デド', 'n': 'ナニヌネノ', 'h': 'ハ  ヘホ', 'b': 'バビブベボ', 'p': 'パピプペポ', 'm': 'マミムメモ', 'j': 'ヤ ユ ヨ', 'ɾ': 'ラリルレロ', 'w': 'ワ   ヲ'}
BASE = {c: ([k] if k and c != 'ヲ' else []) + [VOWEL[v]] for k, row in ROWS.items() for c, v in zip(row, 'aiueo') if c != ' '}
BASE |= {'シ': ['ɕ', 'i'], 'ジ': ['dʑ', 'i'], 'ヂ': ['dʑ', 'i'], 'チ': ['tɕ', 'i'], 'ツ': ['ts', 'ɯ'], 'ヅ': ['z', 'ɯ'], 'ヒ': ['ç', 'i'], 'フ': ['ɸ', 'ɯ'], 'ン': ['n'], 'ッ': [], 'ー': [], 'ヴ': ['b', 'ɯ']}


def phonemes(mora):
    p = list(BASE.get(mora[0], []))
    if len(mora) > 1:
        v = {'ァ': 'a', 'ィ': 'i', 'ゥ': 'ɯ', 'ェ': 'e', 'ォ': 'o', 'ャ': 'a', 'ュ': 'ɯ', 'ョ': 'o', 'ヮ': 'a'}[mora[1]]
        p = p[:-1] + (['j'] if mora[1] in 'ャュョ' and p[0] not in ('ɕ', 'dʑ', 'tɕ') else ['w'] if mora[0] == 'ウ' else []) + [v]
    return p


def phrases(text):
    """[[number of morae, accent]] of the accent phrases"""
    import pyopenjtalk
    out, last = [], None
    for l in pyopenjtalk.make_label(pyopenjtalk.run_frontend(text)):
        a = re.search(r'/A:([\-0-9x]+)\+(\w+)\+(\w+)', l); f = re.search(r'/F:(\w+)_(\w+)', l)
        if re.search(r'-(.+?)\+', l)[1] in ('sil', 'pau') or a[2] == 'xx': last = None; continue
        if last is None or int(a[2]) < last: out.append([int(f[1]), int(f[2])])
        last = int(a[2])
    return out


def judge(job):
    path, say, M, span = job                           # span: [begin, end] of the vowel of every mora, in seconds
    P = phrases(say)
    if sum(n for n, _ in P) != len(M): return None
    y, sr = sf.read(path, dtype='float32'); f0, t = A.f0_track(y, sr); v = f0 > 0
    if v.sum() < 10: return None
    z = 12 * np.log2(np.maximum(f0, 1) / np.median(f0[v])); c = np.full(len(M), np.nan)
    for i, (a, b) in enumerate(span):
        w = v & (t >= a) & (t <= b)
        if w.sum() >= 3: c[i] = np.median(z[w])
    if re.search(r'(か|[ねよな])[？?。]*$|[？?]$', say): c[-1] = np.nan          # …か？ …ね。 the last mora carries the tune of the sentence
    out, i = [], 0
    for n, a in P:
        if n >= 2:
            x = c[i:i + n].copy(); K = ''.join(M[i:i + n]); want = [a, *ALSO.get(K, [])]
            if NOT.search(K): i += n; continue
            if K.endswith('ノ') and n > 3 and A.carry(n - 1, A.special(M[i:i + n])) == A.carry(a, A.special(M[i:i + n])): want.append(0)          # ニホ＼ン, but ニホンノ
            if a < n and np.isnan(x[a:]).all(): want.append(0)                # …で\す with a whispered す: the fall cannot be heard
            r = A.judge(x, want, M[i:i + n])
            if r[0] != 'ok' and i and a != 1:                                  # inside a sentence a phrase may begin high already
                x[0] = np.nan; r2 = A.judge(x, want, M[i:i + n]); r = r2 if r2[0] == 'ok' else r
            out.append([n, a, r[0], r[1], K])
        i += n
    return out


def main():
    import torch, librosa
    import torchaudio.functional as F
    from huggingface_hub import hf_hub_download
    from transformers import Wav2Vec2FeatureExtractor, Wav2Vec2ForCTC
    d = sys.argv[1]; out = f'{d}/accent.json'; Z = json.load(open(out, encoding='utf8')) if os.path.exists(out) else {}
    R = {m['utt']: m for m in json.load(open(f'{d}/results.json', encoding='utf8'))}
    U = [u for u in json.load(open(f'{d}/utterances.json', encoding='utf8')) if u['lang'] == 'ja' and u['mode'] == 'line' and u['id'] not in Z and R.get(u['id'], {}).get('heard')]
    if not U: return print('nothing new')
    V = json.load(open(hf_hub_download(NET, 'vocab.json'), encoding='utf8')); fe = Wav2Vec2FeatureExtractor.from_pretrained(NET); m = Wav2Vec2ForCTC.from_pretrained(NET).to('cuda:0').eval(); J, I = [], []
    for u in U:
        M = []
        for c in R[u['id']]['heard']:                  # what was said, in kana
            if PUNCT.match(c): continue
            if c in SMALL and M: M[-1] += c
            else: M.append(c)
        ph = [(p, i) for i, x in enumerate(M) for p in phonemes(x)]
        if not ph: continue
        y, sr = sf.read(f"{d}/wav/{u['id']}.wav", dtype='float32'); y = librosa.resample(y, orig_sr=sr, target_sr=16000)
        with torch.no_grad(), torch.autocast('cuda', dtype=torch.bfloat16): lp = m(fe(y, sampling_rate=16000, return_tensors='pt').input_values.to('cuda:0')).logits.float().log_softmax(-1)
        try: path, _ = F.forced_align(lp, torch.tensor([[V[p] for p, _ in ph]], device='cuda:0'), blank=V['<pad>'])
        except RuntimeError: continue                  # shorter than its phonemes
        path = path[0].tolist(); start, k, prev = [], -1, None
        for f, s in enumerate(path):
            if s != V['<pad>'] and s != prev: k += 1; start.append(f * .02)
            prev = s
        if len(start) != len(ph): continue
        on = np.abs(y) > .02 * np.abs(y).max(); stop = np.where(on)[0][-1] / 16000; nxt = start[1:] + [stop]
        span = [None] * len(M)
        for (p, i), a, b in zip(ph, start, nxt):
            if p in ('a', 'i', 'ɯ', 'e', 'o', 'n') and p == phonemes(M[i])[-1]: span[i] = [a - .01, min(b - .015, a + .3)]          # the peak of the recognizer lies near the beginning of the sound
        for i, x in enumerate(M):
            if x == 'ー' and i and span[i - 1]: a, b = span[i - 1]; span[i - 1] = [a, (a + b) / 2]; span[i] = [(a + b) / 2, b]
            elif span[i] is None: span[i] = [0, -1]
        J.append((f"{d}/wav/{u['id']}.wav", u['parts'][0]['say'], M, span)); I.append(u['id'])
    del m
    with mp.Pool(min(32, max(2, os.cpu_count() - 4))) as pool: N = pool.map(judge, J, chunksize=8)
    Z.update({u['id']: None for u in U}); Z.update(zip(I, N)); json.dump(Z, open(out, 'w', encoding='utf8'), ensure_ascii=False)
    X = [q for v in N if v for q in v]; print(f"{len(N)} takes, {sum(v is None for v in N)} without a verdict; phrases right {np.mean([q[2] == 'ok' for q in X]):.0%}, unclear {np.mean([q[2] == 'unclear' for q in X]):.0%}, wrong {np.mean([q[2] == 'wrong' for q in X]):.0%}")


if __name__ == '__main__': main()
