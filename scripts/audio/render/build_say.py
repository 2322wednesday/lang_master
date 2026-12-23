"""ja_words.txt -> the "ja" part of say.json, and a comparison with the dictionary engine (reading and accent).

build_say.py [lines.json]          names the words of the course that ja_words.txt does not have yet
"""
import json, os, re, sys, unicodedata, pyopenjtalk
R = os.path.dirname(os.path.abspath(__file__)); W = {}
for l in open(f'{R}/ja_words.txt', encoding='utf8'):
    l = l.strip()
    if l and l[0] != '#':
        a, b, c = (x.strip() for x in l.split('|')); W[a] = {'say': (b or a) + '。', **({} if c == '-' else {'accent': [int(x) for x in c.split(',')]})}
say = json.load(open(f'{R}/say.json', encoding='utf8')); say['ja'] = W; json.dump(say, open(f'{R}/say.json', 'w', encoding='utf8'), ensure_ascii=False, indent=1)
lines = [l for l in json.load(open(sys.argv[1] if len(sys.argv) > 1 else f"{os.environ['LM_TTS_HOME']}/lines.json", encoding='utf8'))['lines'] if l['lang'] == 'ja']
sys.path.insert(0, R); import say_text
hira = lambda t: ''.join(chr(ord(c) - 96) if 'ァ' <= c <= 'ヶ' else c for c in re.sub(r"[\s、。！？!?,.…・’']", '', unicodedata.normalize('NFKC', t)))
def norm(k):   # spelling differences that sound the same
    k = hira(k).replace('ー', '〜').replace('づ', 'ず').replace('ぢ', 'じ').replace('を', 'お')
    V = dict(zip('あかさたなはまやらわがざだばぱゃぁ', 'あ' * 17)); 
    for row, v in (('いきしちにひみりぎじびぴぃ', 'い'), ('うくすつぬふむゆるぐずぶぷゅぅ', 'う'), ('えけせてねへめれげぜでべぺぇ', 'え'), ('おこそとのほもよろごぞどぼぽょぉ', 'お')): V.update({c: v for c in row})
    out = ''
    for c in k:
        p = V.get(out[-1]) if out else None
        if c == '〜' and p: out += p; continue
        if c == 'う' and p == 'お': out += 'お'; continue
        if c == 'い' and p == 'え': out += 'え'; continue
        out += c
    return out.replace('は', 'わ').replace('へ', 'え')
miss = [l['text'] for l in lines if l['kind'] == 'word' and l['text'] not in W]; print('words without an entry:', miss, '| entries not in the list:', [w for w in W if w not in {l['text'] for l in lines}])
bad = acc = 0
for l in lines:
    if l['kind'] == 'kana': continue
    s, a = say_text.ja(l['text']); k = pyopenjtalk.g2p(s, kana=True)
    if norm(k) != norm(re.sub(r'\d+', lambda m: pyopenjtalk.g2p(say_text.kanji_number(int(m[0])), kana=True), l['reading'])): bad += 1; print('READING', l['text'], '→', s, 'engine', k, 'wanted', l['reading'])
    if a is not None:
        nj = pyopenjtalk.run_frontend(s); lab = pyopenjtalk.make_label(nj); ph = {(m[2], m[1]) for x in lab for m in [re.search(r'/F:(\d+)_(\d+)', x)] if m}
        F = [(int(m[1]), int(m[2])) for x in lab for m in [re.search(r'/F:(\d+)_(\d+)', x)] if m]
        n, d = F[0] if F else (0, 0)
        same = any(d == x or (x in (0, n) and d in (0, n)) for x in a)
        if not same or len(set(F)) > 1: acc += 1; print(f'ACCENT {l["text"]} ({s}) mine {a}, engine {sorted(set(F))}')
print('reading differs:', bad, 'accent differs:', acc)
