"""Choose the best take of every line.

pick.py <lines.json> <out dir> <round dir>... [--without reject.json] [--again]      round dir: utterances.json, results.json, kana.json, accent.json, mos.json, tone.json, sounds.json, wav/
Writes <out dir>/picked.json {key: take}, missing.json [keys without a usable take], doubt.json, review.txt (why, and what was heard), usual.json (what is normal for each
voice: known from voices/usual.json, or measured here for a voice that is not in it yet; then copy its entry there)
and accent.json [keys of Japanese sentences whose chosen take still has a doubtful accent: worth more takes].
A take must say the right words; Japanese words must also have the right pitch accent. Among those that do, the most natural
one wins: naturalness score, lively pitch, usual speed and the voice's usual pitch. accept.json lists what the recognizer writes
for something that sounds right (checked by hand): whole texts, or single words such as names. homographs.json: words written alike
but said in two ways, with the sounds they must have. reject.json (verify.py): takes that failed when the finished clip was heard again;
such a take is only used when a line has no other one (picked.json: "doubt"). --again (verify.py): the finished clips are heard for the
second time; two measurements never agree exactly, so the pitch may be a little further off than the first time.
"""
import collections, itertools, json, math, os, re, sys
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import cmudict
import phones, say_text
from transformers import WhisperTokenizer
from kana_norm import norm as kana

argv = sys.argv[1:]; REJECT = set(); AGAIN = '--again' in argv; PITCH = 7.5 if AGAIN else 6          # semitones from the usual pitch of the voice
if AGAIN: argv.remove('--again')
while '--without' in argv: i = argv.index('--without'); REJECT |= set(json.load(open(argv[i + 1]))) if os.path.exists(argv[i + 1]) else set(); del argv[i:i + 2]
lines_path, out, *rounds = argv
LINES = json.load(open(lines_path, encoding='utf8'))['lines']; L = {l['key']: l for l in LINES}
ACCEPT = json.load(open(f'{HERE}/accept.json', encoding='utf8')); SOUND = json.load(open(f'{HERE}/homographs.json', encoding='utf8')); CMU = cmudict.dict(); english = WhisperTokenizer.from_pretrained('openai/whisper-large-v3').normalize
RANGE = {'word': .30, 'gloss': .45, 'kana': .2}


def sounds(text):
    """all pronunciations of a normalized English text, without word borders; unstressed a/i count as one sound (affect, effect)"""
    opts = []
    for w in text.split():
        p = CMU.get(w) or (CMU.get(say_text.words(int(w))) if w.isdigit() and int(w) <= 20 else None)
        if not p: opts.append({w}); continue
        opts.append({' '.join('AX' if x in ('AH0', 'IH0') else x.rstrip('012') for x in q) for q in p})
    return {' '.join(c) for c in itertools.islice(itertools.product(*opts), 200)}


SAME = {b: a for a, bs in ACCEPT['words'].items() for b in bs}


SAME_JA = {kana(a): kana(b) for a, b in ACCEPT['kana'].items()}


def right(l, r):
    heard = r.get('heard')
    if heard is None: return False
    if heard.strip(' .。、') in ACCEPT['texts'].get(l['text'], []): return True
    if l['lang'] == 'ja':
        a, b = kana(say_text.digits_to_kana(l.get('reading') or l['text'])), kana(heard)
        for x, y in SAME_JA.items(): a, b = a.replace(x, y), b.replace(x, y)
        return a == b
    if r.get('error') is not None and r['error'] <= .12: return True                  # Whisper completes phrases: "Wait for it"
    b = f" {english(re.sub(r'(?<=[0-9])[.](?=[0-9]{2} ?[ap]m)', ':', heard.replace('.m.', 'm')))} "
    for x, y in SAME.items(): b = b.replace(f' {x} ', f' {y} ')
    b = b.strip(); w = lambda t: re.sub(r'(?<=[0-9]):(?=[0-9]{2} ?[ap]m)', ':', t.replace('.M.', 'm').replace('.m.', 'm').replace(' Am', ' am').replace(' Pm', ' pm'))
    return any(a == b or a.replace(' ', '') == b.replace(' ', '') or bool(sounds(a) & sounds(b)) for a in (english(w(l['text'])), english(w(r.get('say') or '')).replace('miz ', 'ms ')))


C = collections.defaultdict(list)
for rd in rounds:
    load = lambda n, empty: json.load(open(f'{rd}/{n}', encoding='utf8')) if os.path.exists(f'{rd}/{n}') else empty
    R = {m['utt']: m for m in load('results.json', [])}; K, M, T, S = load('kana.json', {}), load('mos.json', {}), load('tone.json', {}), load('sounds.json', {}); A = load('accent.json', {})
    for u in load('utterances.json', []):
        m = R.get(u['id'])
        if not m: continue
        for i, p in enumerate(u['parts']):
            for k in p['keys']:
                if k not in L: continue
                if 'bad' in m: C[k].append({'bad': m['bad']}); continue
                r = dict(m['parts'][i]); r.pop('contour', None)
                if len(u['parts']) == 1: r.update(heard=m.get('heard'), lp=m.get('lp', -9))
                if u['mode'] == 'kana':
                    z = (K.get(u['id']) or [{}] * len(u['parts']))[i]; r.update(rank=z.get('rank', 99), margin=z.get('margin', -99), top=z.get('top'))
                C[k].append({**r, 'round': rd, 'utt': u['id'], 'mode': u['mode'], 'mos': M.get(u['id']), 'tone': T.get(u['id']), 'sounds': S.get(u['id']), 'phrases': A.get(u['id']), 'say': p['say'], 'question': p['say'].rstrip('」"”')[-1:] in '?？'})
                if len(T.get(u['id']) or []) > 3: C[k][-1]['f0'] = T[u['id']][3]           # two trackers agreed on this one
                if S.get(u['id']) is not None and u['mode'] == 'word' and p['text'] not in SOUND: C[k][-1]['error'] = phones.error(p['say'], S[u['id']])

usable = lambda r: 'bad' not in r
USUAL = json.load(open(f'{HERE}/voices/usual.json', encoding='utf8')) if os.path.exists(f'{HERE}/voices/usual.json') else {}
VOICE = {}                                                                # what is normal for each voice
for lv in {(l['lang'], l['voice']) for l in LINES}:
    X = {w: [r['f0'] for k, l in L.items() if (l['lang'], l['voice']) == lv and l['kind'] != 'kana' and (l['kind'] in ('word', 'gloss')) == w for r in C[k] if usable(r) and r['f0']] for w in (True, False)}
    S = [r for k, l in L.items() if (l['lang'], l['voice']) == lv and l['kind'] in ('sentence', 'dialogue') for r in C[k] if usable(r)]
    if '-'.join(lv) in USUAL: u = USUAL['-'.join(lv)]; VOICE[lv] = dict(f0={True: u['f0_words'], False: u['f0']}, range=tuple(u['range']), mos=tuple(u['mos'])); continue
    if not X[True] and not X[False]: continue
    st = lambda v, d: (float(np.median(v)), float(np.std(v)) or d) if v else (0.0, d)
    VOICE[lv] = dict(f0={w: float(np.median(x or X[not w])) for w, x in X.items()}, range=st([r.get('range', 0) for r in S], 3.0), mos=st([r['mos'] for r in S if r['mos']], .3))


def size(l):                                                              # rough number of syllables
    return len(kana(l.get('reading') or l['text'])) if l['lang'] == 'ja' else max(1, len(re.findall(r'[aeiouy]+', re.sub(r'e\b', '', l['text'].lower()))))


def faults(l, r, med):
    F = []; v = VOICE.get((l['lang'], l['voice'])); k = l['kind']
    if k == 'kana':
        if r['rank'] != 1 and not (r['rank'] == 2 and right(l, r)): F.append('sound')
        if r['gap'] > .2: F.append('pause')
        return F
    want = SOUND.get(l['text'])
    if want and not re.search(want, r.get('sounds') or ''): F.append('sounds')
    if not (want and ' ' not in l['text']) and not right(l, r): F.append('words')
    if r.get('accent') == 'wrong': F.append('accent')
    if r['gap'] > (RANGE.get(k) or (.95 if re.search(r'[,.;:!?—、。！？…]\s*\S', l['text']) else .5)): F.append('pause')
    if l['lang'] == 'en' and k in ('word', 'gloss') and not r['question'] and r.get('tone') and (r['tone'][0] < 3 or (r['tone'][1] > 1 and r['tone'][0] < 7)): F.append('rising')
    if k in ('sentence', 'dialogue', 'sample') and r.get('tone') and re.search(r'[.。]["”」]?$', l['text']) and not re.search(r'[ねよかのなわ]。$', l['text']) and r['tone'][0] < 3 and r['tone'][1] > 1: F.append('rising')       # a statement that sounds like a question
    if abs(math.log(r['dur'] / med)) > .4: F.append('speed')
    if r.get('error') is not None and r['error'] > (.55 if right(l, {**r, 'error': None}) else .34): F.append('sounds')
    if r['f0'] and abs(12 * math.log2(r['f0'] / v['f0'][k in ('word', 'gloss')])) > PITCH: F.append('pitch')
    return [f for f in F if f not in ('rising', 'pitch', 'sounds')] if l['text'] in ACCEPT['tune'] else F          # Uh-huh, Hmm: any tune will do


def accent_cost(r):
    """Japanese sentences: accent phrases that are said in another way than the dictionary has them. One mora late is normal in speech."""
    return min(3.0, sum({'ok': 0, 'unclear': .3, 'wrong': .3 if g == w + 1 else 1.2}[v] for _, w, v, g, _ in r.get('phrases') or []))


def score(l, r, med):
    v = VOICE.get((l['lang'], l['voice'])); s = 0.0
    if l['kind'] == 'kana': return min(r['margin'], 6) + (2 if right(l, r) else 0) - 3 * abs(math.log(r['dur'] / med)) - (max(0, r.get('end', 0)) * .3)
    clip = lambda x, a, b: max(a, min(b, x)); s += 1.0 * clip(r.get('lp', -1), -1.5, 0) * 2
    if r['mos']: s += clip((r['mos'] - v['mos'][0]) / v['mos'][1], -3, 3) * (1 if l['kind'] in ('sentence', 'dialogue', 'sample') else .4)
    if l['kind'] in ('sentence', 'dialogue', 'sample'): s += .35 * clip((r.get('range', 0) - v['range'][0]) / v['range'][1], -2, 1.5)          # lively, but not wild
    s -= 2.5 * abs(math.log(r['dur'] / med)) + (.12 * abs(12 * math.log2(r['f0'] / v['f0'][l['kind'] in ('word', 'gloss')])) if r['f0'] else 0) + 4 * (r.get('error') or 0) + accent_cost(r)
    if r.get('accent') == 'unclear': s -= 2.5
    elif r.get('amargin') is not None: s += .1 * clip(r['amargin'], -1, 8)
    if r.get('tone') and not r['question'] and l['kind'] in ('word', 'gloss'): s += .12 * clip(r['tone'][0], 0, 10) - .2 * clip(r['tone'][1], 0, 5)
    return s


picked, missing, notes = {}, [], []
for l in LINES:
    T = [r for r in C[l['key']] if usable(r)]
    if not T: missing.append(l['key']); notes.append((l, 'no take', [])); continue
    good = [r['dur'] for r in T if l['kind'] == 'kana' or right(l, r) or (r.get('sounds') and re.search(SOUND.get(l['text'], '$^'), r['sounds']))]; med = float(np.median(good or [r['dur'] for r in T]))
    ok = [r for r in T if not faults(l, r, med)]
    if not ok: missing.append(l['key']); notes.append((l, dict(collections.Counter(f for r in T for f in faults(l, r, med))), collections.Counter((r.get('heard') or '', '/'.join(r['top']) if r.get('top') else r.get('sounds') or r.get('got')) for r in T).most_common(4))); continue
    fresh = [r for r in ok if f"{l['key']} {r['utt']}@{r['s']}" not in REJECT]; b = max(fresh or ok, key=lambda r: score(l, r, med)); picked[l['key']] = {k: b[k] for k in ('round', 'utt', 'mode', 's', 'e', 'dur', 'mos', 'heard', 'lp', 'f0', 'range', 'end', 'gap', 'accent', 'got', 'rank', 'margin', 'tone', 'sounds', 'error', 'phrases') if b.get(k) is not None} | {'of': len(T), 'good': len(fresh)} | ({} if fresh else {'doubt': True})
    if not fresh: notes.append((l, 'DOUBTFUL: every good take failed when the finished clip was heard again', collections.Counter(r.get('heard') or '' for r in ok).most_common(4)))
os.makedirs(out, exist_ok=True); json.dump(picked, open(f'{out}/picked.json', 'w', encoding='utf8'), ensure_ascii=False, indent=0); json.dump(missing, open(f'{out}/missing.json', 'w'))
json.dump({'-'.join(lv): {'f0': round(v['f0'][False], 1), 'f0_words': round(v['f0'][True], 1), 'range': [round(x, 2) for x in v['range']], 'mos': [round(x, 3) for x in v['mos']]} for lv, v in sorted(VOICE.items())}, open(f'{out}/usual.json', 'w'), indent=1)
json.dump([k for k, p in picked.items() if any(v == 'wrong' and g != w + 1 for _, w, v, g, _ in p.get('phrases') or [])], open(f'{out}/accent.json', 'w'))
with open(f'{out}/review.txt', 'w', encoding='utf8') as f:
    for l, why, heard in notes: print(l['lang'], l['voice'], l['kind'], repr(l['text']), '|', l.get('reading', ''), '|', l.get('ko', ''), '|', why, '|', heard, file=f)
doubt = [k for k, p in picked.items() if p.get('doubt')]; json.dump(doubt, open(f'{out}/doubt.json', 'w'))
print(f'{len(picked)} of {len(LINES)} lines have a take, {len(doubt)} of them a doubtful one'); n = collections.Counter((l['lang'], l['kind']) for l in LINES); miss = collections.Counter((L[k]['lang'], L[k]['kind']) for k in missing); print('missing:', {f'{a} {b}': f'{c} of {n[a, b]}' for (a, b), c in miss.items()})
for lv, v in sorted(VOICE.items()):
    P = [p for k, p in picked.items() if (L[k]['lang'], L[k]['voice']) == lv and L[k]['kind'] in ('sentence', 'dialogue') and p.get('mos')]; A = [r['mos'] for k, l in L.items() if (l['lang'], l['voice']) == lv and l['kind'] in ('sentence', 'dialogue') for r in C[k] if usable(r) and r['mos']]
    print(lv, f"pitch {v['f0'][False]:.0f} Hz (words {v['f0'][True]:.0f}), naturalness of sentences: all takes {np.mean(A):.2f}, chosen {np.mean([p['mos'] for p in P]):.2f}" if P and A else v)
