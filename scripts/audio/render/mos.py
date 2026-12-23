"""Naturalness of the takes (UTMOSv2, a listening-test predictor): mos.py <round dir>  -> <round dir>/mos.json {utterance: score 1–5}
Takes that failed check.py are left out, and so are lists and kana, where the score says little."""
import json, os, pathlib, sys, time
d = pathlib.Path(sys.argv[1]); out = d / 'mos.json'; M = json.load(open(out)) if out.exists() else {}
heard = {m['utt'] for m in json.load(open(d / 'results.json', encoding='utf8')) if 'bad' not in m}
todo = [u['id'] for u in json.load(open(d / 'utterances.json', encoding='utf8')) if u['mode'] in ('line', 'word') and u['id'] in heard and u['id'] not in M]
if todo:
    import utmosv2
    m = utmosv2.create_model(pretrained=True, device='cuda:0'); t = time.time()
    for i in range(0, len(todo), 1500):
        for x in m.predict(input_dir=d / 'wav', val_list=todo[i:i + 1500], batch_size=32, num_workers=12, num_repetitions=1, verbose=False): M[pathlib.Path(str(x['file_path'])).stem] = round(float(x['predicted_mos']), 3)
        json.dump(M, open(out, 'w')); print(f'{min(i + 1500, len(todo))}/{len(todo)} after {time.time() - t:.0f} s', flush=True)
print(len(M), 'takes scored')
