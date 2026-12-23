"""Which kana does each piece of a recorded chart row sound like?

check_kana.py <utterances.json> <wav dir> <kana.json>      (needs no results.json; finished utterances are kept)
A single syllable is too short for ordinary dictation, so Whisper is asked the other way round: how likely is each of the ~110
kana for this sound? Each kana's average over all pieces of the voice is taken off, or frequent ones would win by default.
Writes {utterance id: [{s, e, rank, margin, top}]}; rank 1 = the wanted kana is the most likely one.
"""
import json, os, sys, numpy as np, soundfile as sf, torch, librosa
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pieces import cut
from transformers import WhisperProcessor, WhisperForConditionalGeneration

utts = [u for u in json.load(open(sys.argv[1], encoding='utf8')) if u['mode'] == 'kana']; d, out = sys.argv[2:4]; N = 'openai/whisper-large-v3'
K = json.load(open(out, encoding='utf8')) if os.path.exists(out) else {}
if all(u['id'] in K for u in utts): print('no new kana'); sys.exit(0)
proc = WhisperProcessor.from_pretrained(N); m = WhisperForConditionalGeneration.from_pretrained(N, dtype=torch.float16).to('cuda:0').eval(); tok = proc.tokenizer
CAND = sorted({p['reading'] for u in utts for p in u['parts']}); idx = {k: i for i, k in enumerate(CAND)}
pre = [tok.convert_tokens_to_ids(t) for t in ('<|startoftranscript|>', '<|ja|>', '<|transcribe|>', '<|notimestamps|>')]; eos = tok.convert_tokens_to_ids('<|endoftext|>')
seqs = [pre + tok.encode(k, add_special_tokens=False) + [eos] for k in CAND]; T = max(map(len, seqs)); ids = torch.tensor([s + [eos] * (T - len(s)) for s in seqs]).cuda(); ln = torch.tensor([len(s) for s in seqs]).cuda()
at = torch.arange(T - 1).cuda()[None]; mask = (at >= len(pre) - 1) & (at < (ln - 1)[:, None])
P = []; K = {}
for u in utts:                                          # all of them again: the averages need every piece
    try: y, sr = sf.read(f"{d}/{u['id']}.wav", dtype='float32')
    except Exception: continue
    sp = cut(y, sr, len(u['parts'])); K[u['id']] = None
    if not sp: continue
    K[u['id']] = []
    for (s, e), p in zip(sp, u['parts']):
        a = librosa.resample(y[max(0, int((s - .03) * sr)):int((e + .05) * sr)], orig_sr=sr, target_sr=16000); a = a / (np.abs(a).max() + 1e-6) * .5
        r = {'s': round(s, 3), 'e': round(e, 3)}; K[u['id']].append(r); P.append((u['voice'], p['reading'], r, np.concatenate([np.zeros(4800, 'f4'), a.astype('f4'), np.zeros(4800, 'f4')])))
L = np.zeros((len(P), len(CAND)), 'f4')
with torch.no_grad():
    for i in range(0, len(P), 16):
        f = proc([p[3] for p in P[i:i + 16]], sampling_rate=16000, return_tensors='pt').input_features.to('cuda:0', torch.float16); enc = m.model.encoder(f).last_hidden_state
        for n in range(len(enc)):
            lo = m(encoder_outputs=(enc[n:n + 1].expand(len(CAND), -1, -1),), decoder_input_ids=ids[:, :-1]).logits.float().log_softmax(-1)
            L[i + n] = ((lo.gather(-1, ids[:, 1:, None])[..., 0]) * mask).sum(1).cpu().numpy()
V = np.array([p[0] for p in P])
for v in set(V): X = L[V == v]; top = X.max(0); L[V == v] = X - np.log(np.exp(X - top).mean(0)) - top
for (v, want, r, _), z in zip(P, L):
    o = np.argsort(-z); e = idx[want]; r.update(rank=int(np.where(o == e)[0][0]) + 1, margin=round(float(z[e] - max(z[k] for k in range(len(CAND)) if k != e)), 2), top=[CAND[k] for k in o[:3]])
json.dump(K, open(out, 'w', encoding='utf8'), ensure_ascii=False)
for v in sorted(set(V)):
    X = [(w, r) for (vv, w, r, _) in P if vv == v]; right = {w for w, r in X if r['rank'] == 1}; print(v, f"{len(X)} pieces, {np.mean([r['rank'] == 1 for _, r in X]):.0%} right; never right:", sorted({w for w, _ in X} - right), '; rows that could not be cut:', sum(K[u['id']] is None for u in utts if u['voice'] == v and u['id'] in K))
