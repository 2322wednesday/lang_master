"""Compare the sounds a recognizer wrote down (IPA, espeak style) with the dictionary (CMUdict): 0 = the same, 1 = nothing in common."""
import itertools, re
import cmudict

CMU = {**cmudict.dict(), 'résumé': [['R', 'EH1', 'Z', 'AH0', 'M', 'EY2']], 'résumés': [['R', 'EH1', 'Z', 'AH0', 'M', 'EY2', 'Z']]}
OK = {'AA': 'ɑː ɑ ɔ ɔː a aː', 'AE': 'æ a ɛ', 'AH': 'ʌ ə ɐ ᵻ ɪ a ɔ', 'AO': 'ɔː ɔ ɑː ɑ oː o', 'AW': 'aʊ', 'AY': 'aɪ', 'B': 'b', 'CH': 'tʃ', 'D': 'd ɾ', 'DH': 'ð', 'EH': 'ɛ e æ', 'ER': 'ɚ ɜː ɹ ə', 'EY': 'eɪ eː e',
      'F': 'f', 'G': 'ɡ', 'HH': 'h', 'IH': 'ɪ ᵻ i ə', 'IY': 'iː i ɪ', 'JH': 'dʒ', 'K': 'k', 'L': 'l', 'M': 'm', 'N': 'n ŋ', 'NG': 'ŋ n', 'OW': 'oʊ oː o', 'OY': 'ɔɪ oɪ', 'P': 'p', 'R': 'ɹ ɾ r', 'S': 's', 'SH': 'ʃ', 'T': 't ɾ ʔ d',
      'TH': 'θ', 'UH': 'ʊ uː ə', 'UW': 'uː ʊ u ʉ', 'V': 'v', 'W': 'w', 'Y': 'j', 'Z': 'z s', 'ZH': 'ʒ dʒ'}
OK = {k: set(v.split()) for k, v in OK.items()}; VOWEL = set('AA AE AH AO AW AY EH ER EY IH IY OW OY UH UW'.split()); VOWELS = set().union(*(OK[v] for v in VOWEL)) - {'ɹ'}
CLOSE = [{'T', 'D'}, {'P', 'B'}, {'K', 'G'}, {'S', 'Z'}, {'F', 'V', 'TH', 'DH'}, {'CH', 'JH', 'SH'}, {'M', 'N', 'NG'}, {'W', 'R', 'L'}]


# the recognizer knows many languages and sometimes writes a short word in another one's signs
OTHER = {'th': 't', 'ph': 'p', 'kh': 'k', 'tɕh': 'tʃ', 'tɕ': 'dʒ', 'tsh': 'tʃ', 'ai': 'aɪ', 'ei': 'eɪ', 'au': 'aʊ', 'ɑu': 'aʊ', 'ou': 'oʊ', 'iɑ': 'a', 'y': 'u', 'ɑɪ': 'aɪ', 'eɑ': 'a'}


def ipa(s):
    """tokens, long ones taken apart: oːɹ -> oː ɹ, əl -> ə l"""
    out = []
    for t in s.split():
        t = re.sub(r'[.0-9]', '', t); t = OTHER.get(t, t)
        if len(t) > 1 and t[-1] == 'ɹ': out += [t[:-1], 'ɹ']
        elif t in ('əl', 'aɪɚ', 'aɪə', 'iə', 'n̩', 'ts'): out += {'əl': ['ə', 'l'], 'aɪɚ': ['aɪ', 'ɚ'], 'aɪə': ['aɪ', 'ə'], 'iə': ['i', 'ə'], 'n̩': ['ə', 'n'], 'ts': ['t', 's']}[t]
        else: out.append(t)
    return out


def cost(want, got):
    if got in OK[want]: return 0.0
    if want in VOWEL: return .5 if got in VOWELS else 1.0
    return .5 if any(want in c and any(got in OK[x] for x in c) for c in CLOSE) else 1.0


def distance(ref, got):
    prev = [float(j) for j in range(len(got) + 1)]
    for i, w in enumerate(ref, 1):
        skip = .3 if w in ('T', 'D', 'HH', 'AH') or (w == 'R' and i > 1) else 1.0          # sounds that running speech often drops
        row = [prev[0] + skip]
        for j, g in enumerate(got, 1): row.append(min(prev[j] + skip, row[-1] + (.3 if g in ('ə', 'ʔ', 'ɹ') else 1.0), prev[j - 1] + cost(w, g)))
        prev = row
    return prev[-1]


def said(word):
    """pronunciations of one written word, or None"""
    w = word.lower().strip("'")
    spelled = [sum(([x.rstrip('012') for x in CMU[c][-1]] for c in w), [])] if word.isupper() and word.isalpha() and 1 < len(word) < 6 else []          # GPU, IT
    return spelled + [[x.rstrip('012') for x in p] for p in CMU.get(w, [])] or None


def error(text, sounds):
    """0 … 1+, or None when a word is not in the dictionary"""
    got = ipa(sounds); opts = []
    for w in re.findall(r"[^\W\d_](?:[^\W\d_]|')*", text.replace('’', "'")):
        p = said(w)
        if not p: return None
        opts.append(p)
    if not opts: return None
    return min(distance(sum(c, []), got) / max(1, sum(map(len, c))) for c in itertools.islice(itertools.product(*opts), 300))
