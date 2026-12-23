#!/bin/bash
# Records what is listed in <round dir>/utterances.json and makes all the checks. Can be run again after an interruption.   round.sh <round dir>
set -euo pipefail
: "${LM_TTS_HOME:?set LM_TTS_HOME to the speech workspace (scripts/audio/README.md, Setup)}"
here=$(cd "$(dirname "$0")" && pwd); d=$1; u=$d/utterances.json
export HF_HOME=$LM_TTS_HOME/hf CUDA_DEVICE_ORDER=PCI_BUS_ID PYTORCH_CUDA_ALLOC_CONF=expandable_segments:True OMP_NUM_THREADS=2
listen() { "$LM_TTS_HOME/venv/eval/bin/python" -I -B "$@"; }
[ -n "${LM_LISTEN_ONLY:-}" ] || "$LM_TTS_HOME/venv/qwen/bin/python" -I -B "$here/takes.py" "$u" "$here/voices/voices.json" "$d/wav"
OMP_NUM_THREADS=1 listen "$here/tone.py" "$d"                       # does the pitch fall at the end?
listen "$here/check.py" "$u" "$d/wav" "$d/results.json"             # what does the dictation hear? pauses, pitch, accent of Japanese words
listen "$here/check_kana.py" "$u" "$d/wav" "$d/kana.json"
OMP_NUM_THREADS=1 listen "$here/check_accent.py" "$d"               # pitch accent of Japanese sentences
listen "$here/check_sounds.py" "$d"                                 # single sounds of English words
listen "$here/mos.py" "$d"                                          # naturalness
