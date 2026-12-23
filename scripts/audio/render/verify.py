"""Hear the finished clips again, the way the app plays them, and drop takes that do not pass a second time.

verify.py prepare <lines.json> <audio dir> <round dir> [<all lines.json> <audio dir of the app>]
                             the clips as a round: utterances.json and wav/ (then: round.sh with LM_LISTEN_ONLY=1). A kana can only be judged
                             next to all the others: when there is one among the lines, the app's other kana clips come along
verify.py judge <lines.json> <audio dir> <round dir> <reject.json>       adds the takes that failed; pick.py --without <reject.json> avoids them
A take can pass by luck, above all short words cut out of a list. Exit code 9 of judge: something new was rejected, pick again.
"""
import hashlib, json, multiprocessing as mp, os, subprocess, sys
import librosa, soundfile as sf
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import say_text


def decode(job):
    src, dst = job; y, _ = librosa.load(src, sr=24000, mono=True); sf.write(dst, y, 24000)


def prepare(lines, audio, d, *app):
    read = lambda f, k: json.load(open(f, encoding='utf8'))[k] if os.path.exists(f) else {}
    todo, clips = read(lines, 'lines'), {k: (c, audio) for k, c in read(f'{audio}/clips.json', 'clips').items()}; os.makedirs(f'{d}/wav', exist_ok=True); U, jobs = [], []
    if app and any(l['kind'] == 'kana' for l in todo):
        mine = {l['key'] for l in todo}; todo += [l for l in read(app[0], 'lines') if l['kind'] == 'kana' and l['key'] not in mine]
        clips = {k: (c, app[1]) for k, c in read(f'{app[1]}/clips.json', 'clips').items()} | clips
    for l in todo:
        c, folder = clips.get(l['key']) or (None, None)
        if not c: continue
        p = {'key': l['key'], 'keys': [l['key']], 'text': l['text'], 'kind': l['kind']}
        if l['lang'] == 'ja':
            say, accent = say_text.ja(l['text']); p.update(say=say, reading=say_text.digits_to_kana(l.get('reading') or l['text']), **({'accent': accent} if accent is not None else {}))
        else:
            s = say_text.en(l['text']); p['say'] = s if isinstance(s, str) else l['text']
            if l['kind'] in ('word', 'gloss') and l.get('ko', '').rstrip(') ').endswith('?') and l['text'][-1].isalpha(): p['say'] = p['say'].rstrip('.') + '?'
        mode = 'kana' if l['kind'] == 'kana' else 'line' if l['kind'] not in ('word', 'gloss') else 'word' if l['lang'] == 'en' else 'one'
        u = f"{l['key']}-{hashlib.sha1(c['take'].encode()).hexdigest()[:8]}"; U.append({'id': u, 'lang': l['lang'], 'voice': l['voice'], 'seed': 0, 'mode': mode, 'text': p['say'], 'parts': [p], 'take': c['take']})
        if not os.path.exists(f'{d}/wav/{u}.wav'): jobs.append((f"{folder}/{l['lang']}/{l['key']}.mp3", f'{d}/wav/{u}.wav'))
    with mp.Pool(min(32, os.cpu_count())) as pool: pool.map(decode, jobs, chunksize=16)
    json.dump(U, open(f'{d}/utterances.json', 'w', encoding='utf8'), ensure_ascii=False); print(len(U), 'clips,', len(jobs), 'of them new')


def judge(lines, audio, d, out):
    subprocess.run([sys.executable, '-I', '-B', f'{HERE}/pick.py', lines, f'{d}/pick', d, '--again'], check=True, stdout=subprocess.DEVNULL)
    failed = set(json.load(open(f'{d}/pick/missing.json'))); bad = {f"{u['parts'][0]['key']} {u['take']}" for u in json.load(open(f'{d}/utterances.json', encoding='utf8')) if u['parts'][0]['key'] in failed}
    old = set(json.load(open(out))) if os.path.exists(out) else set(); json.dump(sorted(old | bad), open(out, 'w'), indent=0); print(len(bad), 'clips do not pass on their own,', len(bad - old), 'of them new')
    sys.exit(9 if bad - old else 0)


if __name__ == '__main__': {'prepare': prepare, 'judge': judge}[sys.argv[1]](*sys.argv[2:])
