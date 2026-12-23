#!/bin/bash
# Records the lines that have no clip yet and writes audio/ (see ../README.md).   run.sh [rounds, default 3]
# audio/ is only touched at the very end: whatever stops this script, it leaves no clip there that has not been heard twice.
set -euo pipefail
: "${LM_TTS_HOME:?set LM_TTS_HOME to the speech workspace (scripts/audio/README.md, Setup)}"
here=$(cd "$(dirname "$0")" && pwd); audio=${AUDIO_DIR:-$(cd "$here/../../.." && pwd)/audio}; lines=$LM_TTS_HOME/lines.json; w=$LM_TTS_HOME/work/$(date +%y%m%d-%H%M%S)
export HF_HOME=$LM_TTS_HOME/hf CUDA_DEVICE_ORDER=PCI_BUS_ID PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True
py() { "$LM_TTS_HOME/venv/eval/bin/python" -I -B "$@"; }
mkdir -p "$w/audio" "$audio"; new=$w/lines.json; dirs=(); seed=$((RANDOM * 1000))        # another seed each time: a clip that is recorded again shall not come out the same
py - "$lines" "$audio/clips.json" "$new" "$w/missing.json" "$here" <<'PY' || { [ $? = 9 ] && exit 0; exit 1; }
import json, os, re, sys
lines, clips, new, missing, here = sys.argv[1:]; sys.path.insert(0, here); import say_text
read = lambda f: json.load(open(f, encoding='utf8'))
have = read(clips)['clips'] if os.path.exists(clips) else {}; voices = read(f'{here}/voices/voices.json')
todo = [l for l in read(lines)['lines'] if l['key'] not in have]; mute = [l for l in todo if l['voice'] not in voices[l['lang']]]; todo = [l for l in todo if l not in mute]
if mute: print(len(mute), 'lines are left to the device voice because voices/ has no', ', '.join(sorted({f"{l['lang']} {l['voice']}" for l in mute})))
words = [l['text'] for l in todo if l['lang'] == 'ja' and l['kind'] == 'word' and l['text'] not in say_text.SAY['ja']]
if words: sys.exit('Nobody would check the pitch accent of these words. Add them to ja_words.txt and run build_say.py first (README): ' + ', '.join(words))
bare = lambda t: re.sub(r'[.。]$', '', t)
for l in todo:
    say = say_text.en(l['text']) if l['lang'] == 'en' else say_text.ja(l['text'])[0]
    if bare(say if isinstance(say, str) else say[0]) != bare(l['text']): print('  will be said as:', l['text'], '→', say)
json.dump({'lines': todo}, open(new, 'w', encoding='utf8'), ensure_ascii=False); json.dump([l['key'] for l in todo], open(missing, 'w'))
print(len(todo), 'lines without a clip'); sys.exit(0 if todo else 9)
PY
for r in $(seq 1 "${1:-3}"); do                                    # several takes of each line, then more of those that have no good one
  d=$w/r$r; mkdir -p "$d"; dirs+=("$d")
  py "$here/plan.py" "$lines" "$d/utterances.json" --round "$r" --keys "$w/missing.json" --seed "$seed"
  "$here/round.sh" "$d"
  py "$here/pick.py" "$new" "$w" "${dirs[@]}"
  [ "$(cat "$w/missing.json")" = '[]' ] && break
done
for i in $(seq 8); do                                              # hear the finished clips again; what fails then gets another take
  py "$here/pick.py" "$new" "$w" "${dirs[@]}" --without "$w/reject.json" > "$w/pick.txt"
  py "$here/export.py" "$new" "$w/picked.json" "$w/audio"
  py "$here/verify.py" prepare "$new" "$w/audio" "$w/heard" "$lines" "$audio"
  LM_LISTEN_ONLY=1 "$here/round.sh" "$w/heard"
  py "$here/verify.py" judge "$new" "$w/audio" "$w/heard" "$w/reject.json" && break || [ $? = 9 ]
done
py "$here/pick.py" "$new" "$w" "${dirs[@]}" --without "$w/reject.json"        # with what the last hearing found
py "$here/export.py" "$lines" "$w/picked.json" "$audio"
echo "still without a clip, or with a doubtful one, and why: $w/review.txt"
