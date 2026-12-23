"""Spoken spelling of a line: what the speech model is given, when that differs from what the app shows.

English: numbers, prices, dates and times in words. Japanese: kanji spelling for words the course still writes in kana (the
model finds the pitch accent from the word, and はし alone does not say which one), and ？ on questions.
say.json holds single exceptions: { "en": { "<text>": "<say>" or [several to try] }, "ja": { "<text>": { "say", "accent" } } }.
"""
import json, os, re

HERE = os.path.dirname(os.path.abspath(__file__))
SAY = json.load(open(os.path.join(HERE, 'say.json'), encoding='utf8'))

ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = '_ _ twenty thirty forty fifty sixty seventy eighty ninety'.split()
ORD = {'one': 'first', 'two': 'second', 'three': 'third', 'five': 'fifth', 'eight': 'eighth', 'nine': 'ninth', 'twelve': 'twelfth'}
MONTHS = 'January February March April May June July August September October November December'.split()


def words(n):
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + ('-' + ONES[n % 10] if n % 10 else '')
    if n < 1000: return ONES[n // 100] + ' hundred' + (' ' + words(n % 100) if n % 100 else '')
    size, name = (10 ** 9, 'billion') if n >= 10 ** 9 else (10 ** 6, 'million') if n >= 10 ** 6 else (1000, 'thousand')
    return words(n // size) + ' ' + name + (' ' + words(n % size) if n % size else '')


def ordinal(n):
    head, sep, last = words(n).rpartition('-') if '-' in words(n) else ('', '', words(n))
    return head + sep + (ORD.get(last) or (last[:-1] + 'ieth' if last.endswith('y') else last + 'th'))


def year(n):
    if 2000 <= n < 2010: return words(n)
    a, b = divmod(n, 100)
    return f"{words(a)} {'hundred' if b == 0 else 'oh ' + ONES[b] if b < 10 else words(b)}"


def decade(tens, century=''):
    """90s, 1990s"""
    if century and tens == '0': return words(int(century) * 100) + 's' if century == '20' else words(int(century)) + ' hundreds'
    return (words(int(century)) + ' ' if century else '') + ('tens' if tens == '1' else TENS[int(tens)][:-1] + 'ies')


MONEY = {'$': ('dollar', 'dollars', 'cent', 'cents'), '£': ('pound', 'pounds', 'penny', 'pence'), '€': ('euro', 'euros', 'cent', 'cents')}


def price(sign, amount, more=''):
    one, some, coin, coins = MONEY[sign]; whole, _, cents = amount.replace(',', '').partition('.')
    if more or len(cents) != 2: return number(amount) + more + ' ' + (one if amount == '1' and not more else some)
    n, c = int(whole), int(cents)
    return ' and '.join(x for x in (n and f'{words(n)} {one if n == 1 else some}', c and f'{words(c)} {coin if c == 1 else coins}') if x)


def number(s):
    s = s.replace(',', '')
    if '.' in s:
        a, b = s.split('.')
        return words(int(a)) + ' point ' + ' '.join(ONES[int(c)] for c in b)
    return words(int(s))


TITLES = {'Ms': 'Miz', 'Mr': 'Mister', 'Mrs': 'Missus', 'Dr': 'Doctor'}          # "Ms." alone comes out as "mibs"


def en(text):
    if text in SAY['en']: return SAY['en'][text]
    t = text.replace('“', '"').replace('”', '"').replace('’', "'")
    for a, b in TITLES.items(): t = re.sub(rf'\b{a}\.(?= |$)', b, t)
    t = re.sub(r'\b([Aa]n?) ([$£€])([\d,.]*\d)( million| billion)?(?= [a-z])', lambda m: f"{m[1]} {(number(m[3]) + (m[4] or '')).replace(' ', '-')}-{MONEY[m[2]][0]}", t)          # a $50 gift card
    t = re.sub(r'([$£€])([\d,.]*\d)( million| billion)?', lambda m: price(m[1], m[2], m[3] or ''), t)
    t = re.sub(r"\b(19|20)(\d)0s\b", lambda m: decade(m[2], m[1]), t); t = re.sub(r"'?\b([1-9])0s\b", lambda m: decade(m[1]), t)
    t = re.sub(r'\b24/7\b', 'twenty-four seven', t)
    t = re.sub(r'\b(\d{3})-(\d{4})\b', lambda m: ', '.join(' '.join(ONES[int(c)] for c in p) for p in m.groups()), t)          # telephone numbers
    t = re.sub(r'\b(\d+(?:[.:]\d+)?) ?[–-] ?(?=\d+(?:[.:]\d+)?\b(?![-–/]))', r'\1 to ', t)
    t = re.sub(r'\b([A-Z])(\d+)(?=B?\b)', r'\1 \2', t)          # Q3, Gate B12, B2B
    t = re.sub(r'\b(\d{1,2}):(\d\d)\b', lambda m: words(int(m[1])) + ('' if m[2] == '00' else ' ' + ('oh ' if m[2][0] == '0' else '') + words(int(m[2]))), t)
    t = re.sub(r'\b(%s) (\d{1,2})\b(?!,? ?\d)' % '|'.join(MONTHS), lambda m: f'{m[1]} {ordinal(int(m[2]))}', t)
    t = re.sub(r'\b(\d+)(?:st|nd|rd|th)\b', lambda m: ordinal(int(m[1])), t)
    t = re.sub(r'\b([Rr]oom) (\d)(\d\d)\b', lambda m: f"{m[1]} {ONES[int(m[2])]} {'oh ' + ONES[int(m[3])] if m[3][0] == '0' else words(int(m[3]))}", t)
    t = re.sub(r'\bnot (\d)0(\d)\b', lambda m: f'not {ONES[int(m[1])]} oh {ONES[int(m[2])]}', t)
    t = re.sub(r'\bextension (\d+)\b', lambda m: 'extension ' + ' '.join(ONES[int(c)] for c in m[1]), t)
    t = re.sub(r'\b(in|since|of) ((?:19|20)\d\d)\b', lambda m: f'{m[1]} {year(int(m[2]))}', t)
    t = re.sub(r'(\d[\d,.]*\d|\d)%', lambda m: number(m[1]) + ' percent', t)
    t = re.sub(r'\b(\d+)B\b', lambda m: words(int(m[1])) + ' B', t)
    t = re.sub(r'\b(\d+)-(?=[a-z])', lambda m: words(int(m[1])).replace(' ', '-') + '-', t)
    t = re.sub(r'\d[\d,]*(?:\.\d+)?', lambda m: number(m[0].rstrip(',')) + (',' if m[0].endswith(',') else ''), t)
    for a, b in SAY.get('en_words', {}).items(): t = re.sub(rf'(?<![\w-]){re.escape(a)}(?![\w])', b, t)
    t = t.replace('—', ' —') if t.rstrip().endswith('—') else t
    return t if t.rstrip()[-1] in '.?!—"' else t.rstrip(',;: ') + '.'


JA_WORDS = {'わたし': '私', 'かさ': '傘', 'さいふ': '財布', 'かぎ': '鍵', 'だれ': '誰', 'ふくろ': '袋', 'あたため': '温め', 'だいじょうぶ': '大丈夫', 'なんですか': '何ですか'}


def ja(text):
    """-> (say, accent or None)"""
    e = SAY['ja'].get(text)
    if e: return e['say'], e.get('accent')
    t = text
    for a, b in JA_WORDS.items(): t = t.replace(a, b)
    t = re.sub(r'\d+', lambda m: kanji_number(int(m[0])), t)
    t = re.sub(r'(?<!そうです)か。', 'か？', t)       # そうですか。 is "I see", said falling
    return t if t[-1] in '。？！…' else t + '。', None


def kanji_number(n):
    d = '〇一二三四五六七八九'; out = ''
    for unit, name in ((10000, '万'), (1000, '千'), (100, '百'), (10, '十')):
        q, n = divmod(n, unit)
        if q: out += ('' if q == 1 and unit < 10000 else kanji_number(q) if q > 9 else d[q]) + name
    return out + (d[n] if n else '')


AGE = {1: 'いっ', 8: 'はっ', 10: 'じゅっ'}          # before さい
DIGIT = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう']


def digits_to_kana(reading):
    """25さい -> にじゅうごさい. Ages are the only figures the Japanese course shows in a reading so far; any others stay, and the line is reported"""
    def f(m):
        n = int(m[1]); t, o = divmod(n, 10)
        if not 0 < n < 100: return m[0]
        return ('' if t == 0 else ('じゅう' if t == 1 else DIGIT[t] + 'じゅう')) .replace('じゅう', 'じゅっ' if o == 0 else 'じゅう') + (AGE.get(o) or DIGIT[o]) + 'さい'
    return re.sub(r'(\d+)さい', f, reading)


if __name__ == '__main__':                    # say_text.py <lines.json>: every line that is said in another way than it is written
    import sys
    for l in json.load(open(sys.argv[1], encoding='utf8'))['lines']:
        s = en(l['text']) if l['lang'] == 'en' else ja(l['text'])[0]
        s = s if isinstance(s, str) else ' / '.join(s)
        if re.sub(r'[.。]$', '', s) != re.sub(r'[.。]$', '', l['text']): print(l['lang'], '|', l['text'], '→', s)
