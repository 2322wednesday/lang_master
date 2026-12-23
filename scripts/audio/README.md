# Recorded voices

The app reads words and sentences with recordings made by an open speech model, because the voices an iPhone gives a web app sound
mechanical. A line without a recording is read by the device voice, so new content works at once and only sounds plainer until its
clips are made. What the app does with them: `docs/SPEC.md` §3.21.

```
audio/clips.json                every clip: language, voice, text, length, size, and the take it came from
audio/<lang>/<key>.mp3          the clips (48 kbps mono); key = lineKey(lang, text, voice) in src/lib/spoken.ts
scripts/audio/lines.mjs         content → list of the lines to record
scripts/audio/build-packs.mjs   clips → public/audio/ (runs before `npm run dev` and `npm run build`)
scripts/audio/render/           lines → clips (Python, needs an NVIDIA GPU with about 24 GB; less: LM_BATCH=16 LM_TOKENS=3000)
```

## Adding clips after a content change

```bash
export LM_TTS_HOME=<speech workspace>                 # outside the repository, see Setup
export CUDA_VISIBLE_DEVICES=<an idle GPU>             # its number in nvidia-smi
node scripts/audio/lines.mjs --missing                # what has no clip yet
node scripts/audio/lines.mjs --out "$LM_TTS_HOME/lines.json"      # all lines: not together with --missing
"$LM_TTS_HOME/venv/eval/bin/python" -I -B scripts/audio/render/build_say.py    # Japanese words without an entry, see below
scripts/audio/render/run.sh                           # records what is missing, checks it, writes audio/
node scripts/audio/build-packs.mjs                    # must report no problems
```

Before recording:

- Every new Japanese word needs a line in `render/ja_words.txt`: shown | spelling for the model | Tokyo pitch accent, for example `はし|箸|1`.
  Without it nobody would notice that はし was said like "bridge", so `run.sh` stops and names the words. Look the accent up, and run
  `build_say.py` again after adding them: it also shows where the dictionary engine disagrees.
- An English word that is said in two ways (close, record, object, live) needs its sounds in `render/homographs.json`. Nothing reports a
  missing one.

`run.sh` takes about ten minutes for a handful of lines and about an hour for a thousand, so run it in the background. It lists the
lines it will say in another way than they are written (numbers, prices, times): correct a wrong one in `say.json`. It records several
takes of every line that has no clip yet, writes down what it hears in each, keeps the best take that says the right words in the
right way, and tries the rest again. Then it hears the finished clips once more. `audio/` is written at the very end; a run that was
interrupted leaves nothing there and starts again from the beginning. What still fails is in the `review.txt` it names at the end:

- the dictation spells it differently though it sounds right (a name, an acronym) → `accept.json`: `"texts": {"<the line>": ["<what was
  heard, without the last full stop>"]}`, or single words in lower case under `"words"`
- the model reads it wrong → give it another spelling in `say.json` (`"en"`, whole texts; `"ja_retry"`, parts of Japanese sentences)
- the reading of a Japanese sentence has figures in it (only ages are known, `say_text.py`) → write the figure with its reading in the
  content, `{3時|さんじ}`

A voice that a dialogue needs but `render/voices/` does not have (Japanese has no `f2` and `m2` yet) is left to the device voice; `run.sh`
says so. To record a clip again, delete its entry from `audio/clips.json` and run the steps above: every run makes other takes.

## How a clip is made

1. `say_text.py` writes the line the way it is spoken: numbers and dates in words, titles in full, kanji for Japanese words the course
   still writes in kana (they decide the pitch accent).
2. `plan.py` lists the takes. Kana are read row by row like a teacher reading the chart (always the whole chart, because each sound is
   compared with all the others), Japanese words in lists of four, everything else on its own.
3. `takes.py` speaks them with [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) 1.7B (Apache-2.0). The voices in `voices/` were
   designed with the same model from a text description. They are not recordings of anybody. The two main English voices have a second
   reference (`…-words.flac`) that reads single words like a dictionary: otherwise about half of them end like a question.
4. The takes are checked (`round.sh`):
   - `check.py` cuts the lists at the pauses, writes down what it hears (Whisper large-v3 for English, kana-whisper for Japanese), and
     measures pauses, speed, pitch and the pitch accent of Japanese words. `check_kana.py` tests single kana against all the others.
   - `check_sounds.py` compares the sounds of English words with CMUdict (`phones.py`). Dictation alone does not notice a wrong sound in
     a word it can guess, or which "record" was said.
   - `tone.py` measures whether the pitch falls at the end. `check_accent.py` compares the accent phrases of Japanese sentences with the
     dictionary (OpenJTalk). It only counts as a preference: the dictionary is not always right about sentences.
   - `mos.py` scores naturalness (UTMOSv2).
5. `pick.py` chooses, `export.py` sets one loudness and writes the MP3 files.
6. `verify.py` has the finished clips checked in the same way (the pitch may be a little further off: two measurements never agree
   exactly). A take that passed by luck the first time is replaced.

## Changing a voice

1. Put a reference recording of 8–12 seconds (statements, not questions: every line copies its melody) and its exact text into `voices/`
   and `voices/voices.json`. English `f1` and `m1` have a second one for single words (`"word"`): replace that too, or remove it.
2. Put the name shown in the app into `voices/names.json`, and delete the voice's entry from `voices/usual.json` (its usual pitch and
   naturalness).
3. Delete the clips of that voice from `clips.json` and run the steps above. Then copy the voice's entry from `usual.json` in the run's
   work folder to `voices/usual.json`: later runs have too few takes to measure it.

Only use voices you have the right to use, never a real person's without their consent.

## Setup

Node 24 (`lines.mjs` reads the TypeScript sources directly), [uv](https://docs.astral.sh/uv/), and two Python environments, since the
packages want different versions:

```bash
uv venv -p 3.12 "$LM_TTS_HOME/venv/qwen" && uv pip install --torch-backend=auto --python "$LM_TTS_HOME/venv/qwen/bin/python" \
  qwen-tts==0.1.1 torch==2.8.0 torchaudio==2.8.0 soundfile
uv venv -p 3.12 "$LM_TTS_HOME/venv/eval" && uv pip install --torch-backend=auto --python "$LM_TTS_HOME/venv/eval/bin/python" \
  torch==2.8.0 torchaudio==2.8.0 transformers==4.57.6 accelerate soundfile librosa pyworld-prebuilt pyloudnorm pyopenjtalk-plus \
  cmudict imageio-ffmpeg "utmosv2 @ git+https://github.com/sarulab-speech/UTMOSv2.git@cc2700db57bb83ee13dc31ebe1b868c254e15d09"
```

These versions made the present clips. The models (about 15 GB) are downloaded on the first run, to `$LM_TTS_HOME/hf` and
`~/.cache/utmosv2`.
