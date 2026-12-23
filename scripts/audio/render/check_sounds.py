"""What sounds does an English word have in the recording?  (single words and phrases)

check_sounds.py <round dir>  -> <round dir>/sounds.json {utterance: phonemes}
Whisper writes words, and it likes likely ones: it hears "Wait for it" in "wait for" and cannot tell the two readings of "record"
apart. This recognizer writes single sounds, in IPA the way espeak does ("k l oʊ z"). pick.py compares them with the dictionary,
and homographs.json holds what words with two readings must sound like: { "<text>": "<regular expression>" } (whole texts of
sentences are possible, too).
"""
import json, os, sys, numpy as np, soundfile as sf, librosa, torch
from huggingface_hub import hf_hub_download
from transformers import Wav2Vec2FeatureExtractor, Wav2Vec2ForCTC
HERE = os.path.dirname(os.path.abspath(__file__)); N = 'facebook/wav2vec2-lv-60-espeak-cv-ft'; d = sys.argv[1]
want = json.load(open(f'{HERE}/homographs.json', encoding='utf8')); out = f'{d}/sounds.json'; S = json.load(open(out, encoding='utf8')) if os.path.exists(out) else {}
todo = sorted((u for u in json.load(open(f'{d}/utterances.json', encoding='utf8')) if u['lang'] == 'en' and len(u['parts']) == 1 and (u['mode'] == 'word' or u['parts'][0]['text'] in want) and u['id'] not in S and os.path.exists(f"{d}/wav/{u['id']}.wav")), key=lambda u: len(u['text']))


def load(u):
    y, sr = sf.read(f"{d}/wav/{u['id']}.wav", dtype='float32'); y = librosa.resample(y, orig_sr=sr, target_sr=16000)
    return np.concatenate([np.zeros(3200, 'f4'), y / (np.abs(y).max() + 1e-6) * .6, np.zeros(3200, 'f4')])


if todo:
    V = {i: t for t, i in json.load(open(hf_hub_download(N, 'vocab.json'), encoding='utf8')).items()}
    fe = Wav2Vec2FeatureExtractor.from_pretrained(N); m = Wav2Vec2ForCTC.from_pretrained(N).to('cuda:0').eval()
    for i in range(0, len(todo), 48):
        b = todo[i:i + 48]; x = fe([load(u) for u in b], sampling_rate=16000, return_tensors='pt', padding=True, return_attention_mask=True).to('cuda:0')
        with torch.no_grad(), torch.autocast('cuda', dtype=torch.bfloat16): ids = m(x.input_values, attention_mask=x.attention_mask).logits.argmax(-1).tolist()
        for u, row, n in zip(b, ids, m._get_feat_extract_output_lengths(x.attention_mask.sum(1)).tolist()):
            row = row[:n]; S[u['id']] = ' '.join(V[k] for k, p in zip(row, [None] + row) if k != p and not V[k].startswith('<'))
    json.dump(S, open(out, 'w', encoding='utf8'), ensure_ascii=False)
print(len(S), 'takes written down in sounds')
