"""Write the chosen takes as the clips of the app.

export.py <lines.json> <picked.json> <audio dir>       audio dir = the audio/ folder of the repository
Every clip gets the same loudness and short quiet edges (audio_out.py). A clip that is already there stays when its take has not
changed (clips.json remembers the take). Clips whose line is gone from lines.json are removed, but a text whose usual voice has
changed keeps its old recording until the new one is there. When many clips would go, the list is wrong: nothing is changed.
"""
import json, multiprocessing as mp, os, sys
import numpy as np, soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from audio_out import finish, mp3

HERE = os.path.dirname(os.path.abspath(__file__))


def make(job):
    key, l, t, d, path = job
    y, sr = sf.read(f"{t['round']}/wav/{t['utt']}.wav", dtype='float32'); y = y[max(0, int((t['s'] - .05) * sr)):int((t['e'] + .08) * sr)]
    z = finish(y, sr); os.makedirs(os.path.dirname(path), exist_ok=True); mp3(z, sr, path)
    return key, {'lang': l['lang'], 'voice': l['voice'], 'text': l['text'], 'ms': round(len(z) / sr * 1000), 'bytes': os.path.getsize(path), 'take': f"{t['utt']}@{t['s']}"}


if __name__ == '__main__':
    lines, picked, out = sys.argv[1:4]
    L = {l['key']: l for l in json.load(open(lines, encoding='utf8'))['lines']}; P = json.load(open(picked, encoding='utf8')); f = f'{out}/clips.json'
    old = json.load(open(f, encoding='utf8'))['clips'] if os.path.exists(f) else {}; path = lambda k, lang: f'{out}/{lang}/{k}.mp3'
    gone = [k for k in old if k not in L]
    if len(gone) > max(50, len(old) // 5): sys.exit(f'{len(gone)} of {len(old)} clips are not in {lines}: was it written with --missing, or for other content? Nothing was changed.')
    keep = {k: c for k, c in old.items() if k in L and c.get('take') == (f"{P[k]['utt']}@{P[k]['s']}" if k in P else c.get('take')) and os.path.exists(path(k, c['lang']))}
    jobs = [(k, L[k], t, out, path(k, L[k]['lang'])) for k, t in P.items() if k in L and k not in keep]
    with mp.Pool(min(32, os.cpu_count())) as pool: new = dict(pool.imap_unordered(make, jobs, chunksize=8))
    clips = {**keep, **new}; waiting = {(l['lang'], l['text']) for k, l in L.items() if k not in clips}
    clips.update({k: old[k] for k in gone if (old[k]['lang'], old[k]['text']) in waiting and os.path.exists(path(k, old[k]['lang']))})
    for lang in ('en', 'ja'):
        for n in os.listdir(f'{out}/{lang}') if os.path.isdir(f'{out}/{lang}') else []:
            if n[:-4] not in clips: os.remove(f'{out}/{lang}/{n}')
    data = {'version': 1, 'voices': json.load(open(f'{HERE}/voices/names.json', encoding='utf8')), 'clips': {k: clips[k] for k in sorted(clips)}}
    with open(f, 'w', encoding='utf8') as h:           # one clip per line: small diffs
        h.write('{"version": 1,\n "voices": ' + json.dumps(data['voices'], ensure_ascii=False) + ',\n "clips": {\n' + ',\n'.join(f'  {json.dumps(k)}: {json.dumps(c, ensure_ascii=False)}' for k, c in data['clips'].items()) + '\n}}\n')
    ms = sum(c['ms'] for c in clips.values()); print(f"{len(new)} written, {len(keep)} kept, {sum(k not in clips for k in L)} lines without a clip; {ms / 60000:.1f} min, {sum(c['bytes'] for c in clips.values()) / 1e6:.1f} MB")
