"""Speech model side (Qwen3-TTS, its own Python environment): utterances.json + voices.json -> <out>/<id>.wav

utterances.json: [{id, lang, voice, seed, text}]. Finished files are skipped, so a stopped run goes on where it was.
"""
import json, os, sys, time
import numpy as np, soundfile as sf, torch
from qwen_tts import Qwen3TTSModel

jobs_path, voices_path, out = sys.argv[1:4]
B = int(os.environ.get('LM_BATCH', '64'))          # most utterances per batch; long texts get smaller batches (TOKENS)
TOKENS = int(os.environ.get('LM_TOKENS', '9000'))
jobs = json.load(open(jobs_path, encoding='utf8'))
VOICES = json.load(open(voices_path, encoding='utf8'))
os.makedirs(out, exist_ok=True)
todo = [j for j in jobs if not os.path.exists(f"{out}/{j['id']}.wav")]
if todo:
    model = Qwen3TTSModel.from_pretrained('Qwen/Qwen3-TTS-12Hz-1.7B-Base', device_map='cuda:0', dtype=torch.bfloat16, attn_implementation='sdpa')
LANG = {'en': 'English', 'ja': 'Japanese'}
t0, sec, done = time.time(), 0.0, 0
style = lambda j: 'word' if j.get('mode') == 'word' and 'word' in VOICES[j['lang']][j['voice']] else ''     # single words: a reference that ends in words read like a dictionary
for lang, v, st in sorted({(j['lang'], j['voice'], style(j)) for j in todo}):
    ref = VOICES[lang][v]; ref = ref[st] if st else ref
    y, sr = sf.read(os.path.join(os.path.dirname(os.path.abspath(voices_path)), ref['file']), dtype='float32')
    prompt = model.create_voice_clone_prompt(ref_audio=(y, sr), ref_text=ref['text'], x_vector_only_mode=False)
    mine = sorted((j for j in todo if (j['lang'], j['voice'], style(j)) == (lang, v, st)), key=lambda j: (len(j['text']), j['seed'], j['id']))
    # The line is joined to the reference text without a blank: "Epoch." + "rely on" would be read like "Epoch.rely on".
    limit = lambda j: int(50 + len(j['text']) * (4.5 if lang == 'ja' else 1.7))     # 12.5 tokens are a second of sound
    i = 0
    while i < len(mine):
        b = mine[i:i + B]
        while len(b) > 1 and len(b) * limit(b[-1]) > TOKENS: b.pop()                 # sorted by length: the last is the longest
        torch.manual_seed(b[0]['seed'] * 100003 + i); torch.cuda.manual_seed_all(b[0]['seed'] * 100003 + i)
        wavs, sr = model.generate_voice_clone(text=[(' ' if lang == 'en' else '') + j['text'] for j in b], language=[LANG[lang]] * len(b), voice_clone_prompt=prompt,
                                              max_new_tokens=limit(b[-1]))
        for j, w in zip(b, wavs):
            w = np.asarray(w, dtype='float32'); tmp = f"{out}/{j['id']}.part.wav"
            sf.write(tmp, w, sr); os.replace(tmp, f"{out}/{j['id']}.wav"); sec += len(w) / sr; done += 1
        i += len(b); torch.cuda.empty_cache()
    print(f'{lang} {v} {st}: {len(mine)} utterances, {sec:.0f} s of audio after {time.time() - t0:.0f} s', flush=True)
print(f'{done} new of {len(jobs)}')
