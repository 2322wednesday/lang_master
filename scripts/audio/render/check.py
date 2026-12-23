"""Listen to the takes with speech recognizers and measure them.

check.py <utterances.json> <wav dir> <results.json>     (finished utterances in results.json are kept)
One record per part (= future clip) of every utterance: what was heard, start and end, pauses, pitch, pitch accent.
English is written down by Whisper large-v3, Japanese by kana-whisper, which writes the sounds it hears, not kanji.
pick.py chooses from these.
"""
import json, os, sys, time, multiprocessing as mp
import numpy as np, soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from pieces import cut
from audio_out import levels
import accent as A

ASR = {'en': 'openai/whisper-large-v3', 'ja': 'sbintuitions/kana-whisper'}


def measure(job):
    u, d = job
    try: y, sr = sf.read(f"{d}/{u['id']}.wav", dtype='float32')
    except Exception as e: return {'utt': u['id'], 'bad': f'no file: {e}'}
    if len(y) < sr * .1 or np.abs(y).max() < .01: return {'utt': u['id'], 'bad': 'silent'}
    sp = cut(y, sr, len(u['parts']))
    if not sp: return {'utt': u['id'], 'bad': 'cannot cut'}
    f0, t = track = A.f0_track(y, sr); db = levels(y, sr); quiet = db < db.max() - 38; R = []
    for p, (s, e) in zip(u['parts'], sp):
        q = quiet[int(s / .005):int(e / .005)]; run = best = 0
        for x in q: run = run + 1 if x else 0; best = max(best, run)
        v = f0[(f0 > 0) & (t >= s) & (t <= e)]; r = dict(key=p['key'], s=round(s, 3), e=round(e, 3), dur=round(e - s, 3), gap=round(best * .005, 2), f0=round(float(np.median(v)), 1) if len(v) > 4 else 0)
        if len(v) > 12:
            z = 12 * np.log2(v / np.median(v)); r['range'] = round(float(np.percentile(z, 95) - np.percentile(z, 5)), 1)
            k = max(4, len(v) // 4); r['end'] = round(float(np.median(z[-k:]) - np.median(z[:-k])), 1)            # pitch of the last quarter against the rest
        if p.get('accent') is not None:
            m = A.morae(p['reading']); c = A.contour(y, sr, len(m), s, e, track); verdict, got, margin = A.judge(c, p['accent'], m)
            r.update(accent=verdict, got=got, amargin=round(float(margin), 2))
        R.append(r)
    return {'utt': u['id'], 'parts': R}


class Ear:
    def __init__(self, lang):
        import torch
        from transformers import WhisperProcessor, WhisperForConditionalGeneration
        self.torch, self.lang, n = torch, lang, ASR[lang]
        self.proc = WhisperProcessor.from_pretrained(n)
        self.m = WhisperForConditionalGeneration.from_pretrained(n, dtype=torch.float16, attn_implementation='sdpa').to('cuda:0').eval()
        if lang == 'ja': from kana_norm import norm; self.norm = norm
        else: self.norm = self.proc.tokenizer.normalize
        t = self.proc.tokenizer.convert_tokens_to_ids; g = self.m.generation_config
        self.pre = [t(x) for x in ('<|startoftranscript|>', f'<|{lang}|>', '<|transcribe|>', '<|notimestamps|>')]; self.eos = t('<|endoftext|>')
        self.never = sorted(set(g.suppress_tokens or []) | set(range(t('<|notimestamps|>'), self.m.config.vocab_size))); self.first = list(g.begin_suppress_tokens or [])

    def hear(self, clips, chars):
        """-> [(text, mean log probability of its tokens)], greedy"""
        torch = self.torch; pad = np.zeros(5600, 'f4'); n = len(clips); past, out, lps = None, [], []
        f = self.proc.feature_extractor([np.concatenate([pad, c / (np.abs(c).max() + 1e-6) * .6, pad]) for c in clips], sampling_rate=16000, return_tensors='pt', device='cuda:0').input_features
        with torch.no_grad():
            enc = self.m.model.encoder(f.to('cuda:0', torch.float16)).last_hidden_state; cur = torch.tensor([self.pre] * n, device='cuda:0'); done = torch.zeros(n, dtype=torch.bool, device='cuda:0')
            for i in range(min(400, int(16 + chars * (2.2 if self.lang == 'ja' else .7)))):
                r = self.m(encoder_outputs=(enc,), decoder_input_ids=cur, past_key_values=past, use_cache=True); past = r.past_key_values
                z = r.logits[:, -1].float(); z[:, self.never] = -torch.inf
                if i == 0: z[:, self.first] = -torch.inf
                lp, k = z.log_softmax(-1).max(-1); k = torch.where(done, self.eos, k); out.append(k); lps.append(torch.where(done, 0., lp)); done = done | (k == self.eos)
                if done.all(): break
                cur = k[:, None]
        ids = torch.stack(out, 1); m = (ids != self.eos).sum(1).clamp(min=1); lp = (torch.stack(lps, 1).sum(1) / m).tolist()
        return list(zip([h.strip() for h in self.proc.batch_decode(ids, skip_special_tokens=True)], lp))


def main():
    utts = json.load(open(sys.argv[1], encoding='utf8')); d, out = sys.argv[2:4]; t0 = time.time(); import librosa
    M = {m['utt']: m for m in json.load(open(out, encoding='utf8'))} if os.path.exists(out) else {}
    todo = [u for u in utts if u['id'] not in M]
    with mp.Pool(min(40, max(2, os.cpu_count() - 4))) as pool: new = {m['utt']: m for m in pool.imap_unordered(measure, [(u, d) for u in todo], chunksize=16)}
    print(f'measured {len(new)} in {time.time() - t0:.0f} s; unusable: {sum("bad" in m for m in new.values())}', flush=True)
    for lang in ('en', 'ja'):
        g = sorted((u for u in todo if u['lang'] == lang and 'parts' in new[u['id']]), key=lambda u: len(u['text']))
        if not g: continue
        ear = Ear(lang); t1 = time.time(); want = lambda p: p['reading'] if lang == 'ja' else p['text']
        for i in range(0, len(g), 48):
            b = g[i:i + 48]; Y = {u['id']: librosa.resample(sf.read(f"{d}/{u['id']}.wav", dtype='float32')[0], orig_sr=24000, target_sr=16000) for u in b}
            for u, (h, lp) in zip(b, ear.hear([Y[u['id']] for u in b], max(len(u['text']) for u in b))):
                new[u['id']].update(heard=h, lp=round(lp, 3), ok=ear.norm(' '.join(want(p) for p in u['parts'])) == ear.norm(h))
            multi = [(u, r, p) for u in b if len(u['parts']) > 1 for r, p in zip(new[u['id']]['parts'], u['parts'])]
            for j in range(0, len(multi), 64):
                c = multi[j:j + 64]
                for (u, r, p), (h, lp) in zip(c, ear.hear([Y[u['id']][max(0, int((r['s'] - .03) * 16000)):int((r['e'] + .06) * 16000)] for u, r, _ in c], max(len(p['say']) for *_, p in c))):
                    r.update(heard=h, lp=round(lp, 3), ok=ear.norm(want(p)) == ear.norm(h))
            if i // 48 % 25 == 0: print(f'{lang} {i + len(b)}/{len(g)} after {time.time() - t1:.0f} s', flush=True)
        del ear
    M.update(new); json.dump([M[u['id']] for u in utts], open(out, 'w', encoding='utf8'), ensure_ascii=False); print(f'done in {time.time() - t0:.0f} s')


if __name__ == '__main__': main()
