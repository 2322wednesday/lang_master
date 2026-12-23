"""lines.json (scripts/audio/lines.mjs --out) -> utterances.json: what to have the speech model say, how often.

plan.py <lines.json> <utterances.json> [--round N] [--keys keys.json] [--seed N]
Sentences and English words are said one by one. Japanese words are said in lists of four, which gives a steadier voice and pitch
accent than a word on its own; kana are read row by row like a teacher reading the chart, always the whole chart, because
check_kana.py compares every sound with all the others. check.py cuts the lists at the pauses.
--keys limits it to those lines. Later rounds (--round 2, 3 …) try again what pick.py could not fill, with new seeds and more takes.
--seed: the same line, round and seed give the same takes again; another seed gives others.
"""
import argparse, hashlib, json, os, random, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import say_text

ap = argparse.ArgumentParser(); ap.add_argument('lines'); ap.add_argument('out'); ap.add_argument('--round', type=int, default=1); ap.add_argument('--keys'); ap.add_argument('--seed', type=int, default=0); a = ap.parse_args()
ALL = json.load(open(a.lines, encoding='utf8'))['lines']; only = set(json.load(open(a.keys))) if a.keys else None
LINES = ALL if only is None else [l for l in ALL if l['key'] in only]
U, base = [], a.seed + (a.round - 1) * 100
TRIES = {'ja': 5, 'en': 3, 'word': 5} if a.round == 1 else {'ja': 10, 'en': 8, 'word': 8}

ROWS = ['あ い う え お', 'か き く け こ', 'さ し す せ そ', 'た ち つ て と', 'な に ぬ ね の', 'は ひ ふ へ ほ', 'ま み む め も', 'や ゆ よ', 'ら り る れ ろ', 'わ を ん', 'が ぎ ぐ げ ご', 'ざ じ ず ぜ ぞ', 'だ ぢ づ で ど', 'ば び ぶ べ ぼ', 'ぱ ぴ ぷ ぺ ぽ',
        'きゃ きゅ きょ', 'しゃ しゅ しょ', 'ちゃ ちゅ ちょ', 'にゃ にゅ にょ', 'ひゃ ひゅ ひょ', 'みゃ みゅ みょ', 'りゃ りゅ りょ', 'ぎゃ ぎゅ ぎょ', 'じゃ じゅ じょ', 'びゃ びゅ びょ', 'ぴゃ ぴゅ ぴょ',
        'ああ いい うう ええ おお', 'ファ フィ フェ フォ', 'ティ ディ', 'ウィ ウェ ウォ', 'シェ ジェ チェ']
SOUND = {'を': 'お', 'ぢ': 'じ', 'づ': 'ず', 'えい': 'ええ', 'おう': 'おお'}          # written differently, sounds the same: use that recording


def add(lang, voice, seed, parts, mode, text=None):
    text = text or ''.join(p['say'] for p in parts)
    U.append({'id': f"{lang}-{voice}-{hashlib.sha1(f'{mode}|{text}'.encode()).hexdigest()[:12]}-s{seed}", 'lang': lang, 'voice': voice, 'seed': seed, 'mode': mode, 'text': text, 'parts': parts})


def part(l):
    if l['lang'] == 'en':
        s = say_text.en(l['text'])
        if isinstance(s, str) and l['kind'] in ('word', 'gloss') and l.get('ko', '').rstrip(') ').endswith('?') and l['text'][-1].isalpha(): s = s.rstrip('.') + '?'          # Any news = 소식 있나요?
        return {'key': l['key'], 'text': l['text'], **({'say': s} if isinstance(s, str) else {'say': s[0], 'options': s})}
    s, acc = say_text.ja(l['text']); r = l.get('reading') or l['text']
    r = say_text.digits_to_kana(r); return {'key': l['key'], 'text': l['text'], 'say': s, 'reading': r, **({'accent': acc} if acc is not None else {})}


kana = [l for l in LINES if l['kind'] == 'kana']; want = {}
for l in kana: want.setdefault((l['voice'], SOUND.get(l['text'], l['text'])), []).append(l['key'])
for v in sorted({v for v, _ in want}):
    for row in ROWS:
        units = row.split()
        for s in range(5 if a.round == 1 else 10):
            add('ja', v, base + s, [{'key': (want.get((v, u)) or [None])[0], 'keys': want.get((v, u), []), 'text': u, 'say': u + '。', 'reading': SOUND.get(u, u)} for u in units], 'kana')


def other(text):
    """the same Japanese sentence written in another way: that often changes a wrong pitch accent"""
    for a, b in say_text.SAY['ja_retry']: text = text.replace(a, b)
    return text


def merged(lines):
    """one part per thing to say: にほん and 日本 are two lines of the app but one recording"""
    M = {}
    for l in lines:
        p = part(l); q = M.setdefault((l['lang'], l['voice'], p['say'], p.get('reading')), {**p, 'keys': [], 'lang': l['lang'], 'voice': l['voice'], 'kind': l['kind']}); q['keys'].append(l['key'])
    return list(M.values())


is_word = lambda l: l['lang'] == 'ja' and l['kind'] == 'word'
words, company = merged(filter(is_word, LINES)), merged(filter(is_word, ALL))
for v in sorted({w['voice'] for w in words}):
    W = [w for w in words if w['voice'] == v]; have = {w['say'] for w in W}; fill = [{**w, 'keys': []} for w in company if w['voice'] == v and w['say'] not in have]
    for s in range(8 if a.round == 1 else 14):
        rnd = random.Random(1000 * a.round + s); G = list(W); rnd.shuffle(G); G += rnd.sample(fill, min(len(fill), -len(G) % 4))      # a short list gets other words for company
        for i in range(0, len(G), 4):
            P = G[i:i + 4]; comma = s % 8 >= 5
            add('ja', v, base + s, P, 'list', '、'.join(p['say'].rstrip('。') for p in P) + '。' if comma else None)
    for s in range(2 if a.round == 1 else 4):
        for p in W: add('ja', v, base + s, [p], 'one')
for l in merged(l for l in LINES if l['kind'] != 'kana' and not (l['lang'] == 'ja' and l['kind'] == 'word')):
    mode = 'word' if l['kind'] in ('word', 'gloss') else 'line'; o = l.pop('options', [l['say']])
    if a.round > 1 and l['lang'] == 'ja' and other(l['say']) != l['say']: o = [other(l['say']), l['say']]
    for s in range(max(len(o) * 2, TRIES['word' if mode == 'word' else l['lang']]) if len(o) > 1 else TRIES['word' if mode == 'word' else l['lang']]): add(l['lang'], l['voice'], base + s, [{**l, 'say': l['say'] if l['lang'] == 'ja' else o[s % len(o)]}], mode, o[s % len(o)])
assert len({u['id'] for u in U}) == len(U), 'two utterances share an id'
json.dump(U, open(a.out, 'w', encoding='utf8'), ensure_ascii=False)
from collections import Counter
print(len(U), 'utterances', dict(Counter((u['lang'], u['mode']) for u in U)))
