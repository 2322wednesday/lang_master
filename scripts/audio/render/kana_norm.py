"""One spelling per sound, so that two kana readings can be compared (センセー = せんせい, コンニチワ = こんにちは)."""
import re, unicodedata, functools, pyopenjtalk

_ROWS = {'あ': 'あかさたなはまやらわがざだばぱゃぁゎ', 'い': 'いきしちにひみりぎじびぴぃ', 'う': 'うくすつぬふむゆるぐずぶぷゅぅ', 'え': 'えけせてねへめれげぜでべぺぇ', 'お': 'おこそとのほもよろごぞどぼぽょぉ'}
_V = {c: v for v, row in _ROWS.items() for c in row}
PUNCT = re.compile(r"[\s、。！？!?,.…・’'「」『』“”\"\-〜~()（）]")


def hira(t):
    t = PUNCT.sub('', unicodedata.normalize('NFKC', t))
    return ''.join(chr(ord(c) - 96) if 'ァ' <= c <= 'ヶ' else c for c in t)


def norm(kana):
    out = ''
    for c in hira(kana).replace('づ', 'ず').replace('ぢ', 'じ').replace('を', 'お').replace('ヴ', 'ぶ').replace('ゔ', 'ぶ'):
        p = _V.get(out[-1]) if out else None
        if c == 'ー': out += p or ''
        elif c == 'う' and p == 'お': out += 'お'
        elif c == 'い' and p == 'え': out += 'え'
        else: out += c
    out = out.replace('は', 'わ').replace('へ', 'え')
    return re.sub('(?<=[おこそとのほもよろごぞどぼぽょ])わ', 'あ', out)          # ココア and ココワ are one sound; applied to both sides


@functools.lru_cache(maxsize=None)
def reading(text):
    """kana of a Japanese text, by the dictionary engine"""
    t = PUNCT.sub(lambda m: '、' if m[0] in '、。！？!?,.…' else '', unicodedata.normalize('NFKC', text)).strip('、')
    return pyopenjtalk.g2p(t, kana=True) if t else ''
