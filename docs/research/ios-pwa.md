# iOS Safari & Home Screen Web App (standalone PWA): what matters for Lang Master (research as of 2026-12-22, iOS/Safari 27.3)

## Summary
1. Current platform: Safari/iOS 27.3 shipped 2026-12-14. Since iOS 26, any site added to the Home Screen opens as a web app by default. Home Screen apps keep their own cookies and storage, separate from Safari.
2. TTS works in standalone mode and offline, but WebKit only exposes the built-in compact "system" voices. Enhanced, Premium and Siri voices downloaded in Settings never reach the Web Speech API. On iOS the first `speak()` must happen inside a tap. Since 2026 the voice list can load asynchronously, so the app needs a defensive wrapper.
3. Device TTS is fine as a fallback only. Core audio should be pre-generated: VOICEVOX for Japanese (credit required) and Kokoro-82M (Apache-2.0) for English, encoded as AAC 32 kbps mono (about 15 KB per sentence). That comes to about 45–90 MB for 3,000–6,000 sentences, downloaded per unit rather than precached.
4. `webkitSpeechRecognition` now returns results in Home Screen apps on iOS 26.6–27.2 (undocumented). However, iOS 27.0–27.3 has a regression where only the first session per launch works. A fix landed in WebKit on 2026-12-14 but has not shipped. Speech recognition should be an optional extra. The core speaking exercise should be record-and-compare with self-rating, with keyboard dictation as the fallback.
5. Microphone: Home Screen apps ask for permission again on every launch. While the mic is open, playback gets quieter or moves to the earpiece. On iOS 27.x, TTS mutes a live mic track. So listening and recording must be separate steps, and mic tracks must be stopped after each recording.
6. Storage: Safari's 7-day counter does not delete a Home Screen app's own (first-party) data. The quota is about 60% of disk, and `persist()` is granted by heuristic, which favours Home Screen apps. Data is still lost if the icon is deleted or iOS evicts it, so the app should back up through the share sheet (a JSON File). Never use `<a download>`: in standalone mode it can leave the user on a screen with no way back except force-quitting.
7. Service worker: use vite-plugin-pwa with `registerType:'prompt'`, call `registration.update()` whenever the app becomes visible, and precache only the app shell and JSON. GitHub Pages' `max-age=600` does no harm because Workbox revisioned precache entries bypass the HTTP cache.
8. There is no way to schedule a local notification, and Web Push needs a server. Keep the Google Calendar 07:30 reminder. The app badge only appears after the user grants notification permission.
9. Handing off to Claude: copy the prompt to the clipboard first, then open `claude://…` or claude.ai. Out-of-scope links open in an in-app Safari sheet that does not have the user's Safari login. Prefilling a prompt in the mobile app is undocumented and must be tested.
10. Japanese text must be marked `lang="ja"` (plus a Hiragino font stack) to get Japanese glyph forms; WebKit's font fallback is locale-aware (seen in source, confirm on device). The rest of the UI uses `lang="ko"`.

---

## Findings

> Labels used below: **Verified** = stated in a primary source (WebKit source code or commits, WebKit or Apple docs, release notes, bug reports). **Inference** = my reasoning or extrapolation; test it on the device.
> Release dates (from Apple's Safari release notes): 26.0 2025-09-15 · 26.2 2025-12-12 · 26.4 2026-03-24 · 26.5 2026-05-11 · 27.0 2026-09-14 · 27.2 2026-10-26 · 27.3 2026-12-14.

### 0. Capability matrix (Home Screen app = standalone)

| Feature | Safari tab | Home Screen app | Status for Lang Master |
|---|---|---|---|
| `speechSynthesis` | ✅ | ✅ (no standalone-specific bug found) | Use as fallback, through the wrapper |
| Enhanced/Premium/Siri voices via Web Speech | ❌ | ❌ | Ship pre-generated audio |
| `webkitSpeechRecognition` | ✅ (14.5+) | ⚠️ works on 26.6–27.2 but iOS 27 regression | Optional "beta" feature only |
| `getUserMedia` + `MediaRecorder` (audio/mp4) | ✅ | ✅ (asks again every launch) | Core shadowing feature |
| IndexedDB / localStorage / Cache Storage | ✅ | ✅ separate from Safari | IndexedDB primary, plus backups |
| `navigator.storage.persist()/estimate()` | ✅ | ✅ (granted by heuristic) | Call at first standalone launch |
| Service worker / offline | ✅ | ✅ (no background sync) | vite-plugin-pwa, `prompt` mode |
| `<a download>` / blob download | ✅ | ❌ broken or traps navigation | Don't use |
| Web Share with files | ✅ | ✅ | Backup export |
| Web Push / local scheduled notifications | ❌ / ❌ | Push only with a server / ❌ | Calendar reminder instead |
| Badging API | ❌ | ✅ after notification permission | Optional |
| Clipboard write | ✅ (inside a tap) | ✅ (inside a tap) | Claude handoff |
| Screen Wake Lock | ✅ | ✅ (fixed in 18.4) | Optional during drills |

---

### 1. Text-to-speech (`speechSynthesis`) in Safari and standalone mode

**Finding:**
- **Verified: availability.** Speech synthesis has been supported since iOS 7 and is listed as working for Home Screen apps. I found no standalone-specific TTS bug. Every voice WebKit exposes is created with `localService: true` (on-device), so TTS works offline. The `SpeechSynthesisAPIEnabled` preference has `disableInLockdownMode: true`, so with Lockdown Mode on, speech synthesis (and recognition) is unavailable.
- **Verified: which voices are exposed.** WebKit builds the list from `AVSpeechSynthesisVoice speechVoicesIncludingSuperCompact` and keeps only voices where `voice.isSystemVoice` is true. The code comment reads "Only show built-in voices when requesting through WebKit to reduce fingerprinting surface area" (commit 280613@main, 2024-07). The earlier code kept only `quality == AVSpeechSynthesisVoiceQualityDefault`. Commit 262117@main (2023-03) says that when iOS upgrades a compact voice to a better one, the old compact voices "are not available to WebKit… WebKit … can only use these compact voices". An Apple Frameworks Engineer said on the Apple Developer Forums (Jan 2023): *"it is expected that with Web Speech APIs only the pre-installed voices are available. Optionally downloadable voices are not available."* WebKit bug 290497 ("only low quality ones are available") is still NEW and InRadar as of Nov 2026. **Conclusion: voices the user downloads in Settings › Accessibility › Spoken Content (Enhanced/Premium) and Siri voices are not available to the web app.**
- **Verified: list quality varies by iOS version.** On iOS 16.0.2+ Kyoko (ja-JP) was reported missing (bug 250665; Apple could not reproduce it). On iOS 18, the reporter said "Only low-quality 'Eloquence' group voices are listed" (bug 250665 c4; the forum thread reports the same for German). Every voice reports `default: true`, so the user's default voice cannot be detected (Readium; WebKit code passes `isDefault = true`).
- **Verified: `lang` without `voice` still speaks.** When `utterance.voice` is null, WebKit calls `[AVSpeechSynthesisVoice voiceWithLanguage: utterance.lang]` (PlatformSpeechSynthesizerCocoa.mm). Bug 250665 confirms Japanese "still can be spoken … though there are no Japanese voice[s]" in the list. **Inference:** when only Eloquence or novelty voices are listed, setting only `lang` probably gives a better voice than choosing one from the list. Whether it can ever pick an Enhanced voice is untested.
- **Inference (community lists): voice names to expect.** ja-JP: Kyoko (compact), possibly O-Ren, Hattori or Otoya. en-US: Samantha, plus legacy MacinTalk voices (Fred, Junior, Kathy, Ralph) and novelty voices (Albert, Bad News, Bahh, Bells, Boing, Bubbles, Cellos, Good News, Jester, Organ, Superstar, Trinoids, Whisper, Wobble, Zarvox). en-GB: Daniel. Most languages also have Eloquence voices (Eddy, Flo, Grandma, Grandpa, Reed, Rocko, Sandy, Shelley). Read the real list on the device.
- **Verified: `getVoices()` and `voiceschanged` timing.** `voiceschanged` was implemented for Cocoa in 267210@main (2023-08, Safari 17 era). Since 305673@main (2026-01-15), the list is fetched asynchronously on OS 26.3+. A new layout test checks that "the voice list can initially be empty and populated after voiceschanged event". So `getVoices()` can return `[]` at startup on iOS 26.4+/27 (the exact shipping release is an inference).
- **Verified: user-gesture rule.** On iOS, `SpeechSynthesis::speak()` returns silently, without queueing the utterance or firing any event, unless it is called while processing a user gesture. The first gesture-initiated `speak()` lifts the restriction for that document (`RequireUserGestureForSpeechStart`, tied to `requiresUserGestureForAudioPlayback`; bug 223473). After a page reload, unlock again.
- **Verified: cancel and queue bugs.** Safari 26.0 fixed "pending utterances do not receive an error event when speech synthesis is cancelled". Safari 27.0 fixed "calling `speechSynthesis.cancel()` removed utterances queued by subsequent `speak()` calls" (46151521). So on iOS ≤ 26.x, a `speak()` placed right after `cancel()` can be lost. In WebKit main, `cancel()` now fires `error` (`canceled`) immediately. When the page is suspended, WebKit clears the queue **without firing events** (`stopPlatformSpeech`), so `onend` never arrives. A 2026 report (bug 321436 c2) says "the speechSynthesis queue can stall after an utterance's onend never fires". Older advice: keep a reference to each utterance until it finishes, or its handlers may never fire (talkrapp).
- **Verified: rate scaling.** WebKit maps rate `r < 1` to `r × 0.5` (the AVSpeech default) and `r ≥ 1` to `0.5 + (r−1) × 0.5`. The AVSpeech maximum is 1.0, so `r ≥ 2` saturates (source code; bug 258587, intended "ramping"). Useful range is 0.5–1.4; 0.75 means "slow".
- **Verified: audio interactions.** TTS ducks other audio, including Web Audio, for about 1 s after it ends (bug 278598, iOS 17, NEW). **On iOS 27, `speak()` mutes a live `getUserMedia` mic track, which never unmutes until the stream is re-acquired** (bug 218815 regression: reported on 27.0, 27.0.1 and 27.2 in comments 24–27; comment 27 says 26.7 was fine). Setting `navigator.audioSession.type='play-and-record'` did not help, and `'ambient'` made `getUserMedia` fail (c27). WebKit main fixed this on 2026-11-07 (326042@main: "Speak on an auxiliary audio session … so speech mixes with other audio"). Comment 31 says the fix is not in 27.3 beta 2, and the 27.3 notes list no speech fixes, so assume 27.3 is still affected.
- **Low confidence: silent switch.** A 2019 article says TTS in iOS Safari is silent when the ring/silent switch is on. I found no current primary source. The auxiliary-session change above may alter this. Test it.
- **Verified: long text.** No iOS length cutoff is documented. The ~15 s cutoff is a Chrome-desktop issue (Readium).
- **Low confidence: "first utterance silent or clipped".** This is anecdotal. The warm-up utterance (below) covers both this and the gesture rule.

**Confidence:** High for voice filtering, the gesture rule, rate mapping and the cancel/queue behaviour (WebKit source plus an Apple engineer statement). Medium for which voice names a given iPhone lists and for the async-list release. Low for silent-switch and first-utterance behaviour. iOS versions: 26.0 / 27.0 fixes as noted; 27.0–27.3 mic-mute regression.

**Sources:**
- https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/cocoa/PlatformSpeechSynthesizerCocoa.mm
- https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/speech/SpeechSynthesis.cpp
- https://commits.webkit.org/280613@main · https://commits.webkit.org/262117@main · https://commits.webkit.org/267210@main · https://commits.webkit.org/305673@main · https://commits.webkit.org/326042@main
- https://developer.apple.com/forums/thread/723503 (Apple Frameworks Engineer statement)
- https://bugs.webkit.org/show_bug.cgi?id=290497 · https://bugs.webkit.org/show_bug.cgi?id=250665 · https://bugs.webkit.org/show_bug.cgi?id=223473 · https://bugs.webkit.org/show_bug.cgi?id=258587 · https://bugs.webkit.org/show_bug.cgi?id=278598 · https://bugs.webkit.org/show_bug.cgi?id=218815 · https://bugs.webkit.org/show_bug.cgi?id=321436
- https://readium.org/speech/docs/WebSpeech.html · https://talkrapp.com/speechSynthesis.html
- https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes · https://developer.apple.com/documentation/safari-release-notes/safari-27-release-notes
- https://github.com/WebKit/WebKit/blob/main/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml (Lockdown Mode flags)

**Recommendation for Lang Master:** wrap all TTS in `src/lib/tts.ts` with these behaviours:
1. Load voices by polling and listening for `voiceschanged`, with a 3 s timeout.
2. Pick voices by name from a preference list, excluding Eloquence and novelty voices. If nothing good is listed, set only `lang`.
3. Unlock on the first `click` (capture phase) with a silent utterance.
4. Run one utterance at a time through our own promise queue, cancelling the current one and waiting 100 ms when needed.
5. Use a watchdog timeout, plus a "blocked" check at 500 ms that shows a ▶ button.
6. Call `cancel()` on `visibilitychange: hidden`.
7. Clamp rate to 0.5–1.4.
8. Add a Settings screen that lists the device's ja/en voices with a preview button and stores the chosen `voiceURI`.
9. Never call TTS while a mic stream is open (see §3).
10. Give each content item an optional `ttsText` override for kanji readings (e.g. `今日` → `きょう`), counters, numbers and English acronyms.

```ts
// src/lib/tts.ts — defensive speechSynthesis wrapper for iOS WebKit (sketch)
export type TtsLang = 'ja-JP' | 'en-US' | 'en-GB';
export type TtsResult = 'end' | 'canceled' | 'error' | 'timeout' | 'blocked' | 'unsupported';

const synth: SpeechSynthesis | undefined = (globalThis as any).speechSynthesis;
const PREFERRED: Record<TtsLang, string[]> = {
  'ja-JP': ['Kyoko', 'O-Ren', 'Otoya', 'Hattori'],
  'en-US': ['Samantha', 'Ava', 'Allison', 'Susan', 'Tom', 'Alex'],
  'en-GB': ['Daniel', 'Kate', 'Serena', 'Arthur', 'Martha'],
};
// Eloquence + legacy/novelty voices: unsuitable as pronunciation models
const AVOID = /^(Eddy|Flo|Grandma|Grandpa|Reed|Rocko|Sandy|Shelley|Albert|Bad News|Bahh|Bells|Boing|Bubbles|Cellos|Good News|Jester|Organ|Superstar|Trinoids|Whisper|Wobble|Zarvox|Fred|Junior|Kathy|Ralph)\b/i;

let voices: SpeechSynthesisVoice[] = [];
let chain: Promise<unknown> = Promise.resolve();          // our own serial queue
let gen = 0;                                              // bumped by stopTts(): already-queued jobs are dropped
let finishCurrent: ((r: TtsResult) => void) | null = null;
const alive = new Set<SpeechSynthesisUtterance>();        // keep refs so handlers fire
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const norm = (l: string) => l.replace('_', '-').toLowerCase();

export function loadVoices(timeoutMs = 3000): Promise<SpeechSynthesisVoice[]> {
  if (!synth) return Promise.resolve([]);
  return new Promise(resolve => {
    const check = () => { voices = synth.getVoices(); if (voices.length) finish(); };
    const finish = () => { clearInterval(poll); clearTimeout(timer);
      synth.removeEventListener('voiceschanged', check); resolve(voices); };
    synth.addEventListener('voiceschanged', check);         // list may arrive async (WebKit 2026)
    const poll = setInterval(check, 250);
    const timer = setTimeout(finish, timeoutMs);
    check();
  });
}

export function pickVoice(lang: TtsLang, savedURI?: string): SpeechSynthesisVoice | null {
  const same = voices.filter(v => norm(v.lang) === norm(lang));
  const saved = same.find(v => v.voiceURI === savedURI);
  if (saved) return saved;
  for (const name of PREFERRED[lang]) {
    const v = same.find(v => v.name.startsWith(name) && !AVOID.test(v.name));
    if (v) return v;
  }
  return null; // only Eloquence/novelty listed → set lang only; iOS picks its default voice
}

/** Install once at startup: the first speak() must run inside a user gesture on iOS. */
export function installTtsGuards(): void {
  if (!synth) return;
  const unlock = () => {                                   // 'click' = always a user gesture, never fired by scrolls
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    synth.speak(u);                                        // lifts RequireUserGestureForSpeechStart for this document
  };
  addEventListener('click', unlock, { capture: true, once: true }); // capture: runs before the button's own handler
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopTts(); });
}

export function stopTts(): void { gen++; synth?.cancel(); finishCurrent?.('canceled'); }

export function speak(text: string, lang: TtsLang, opts: { rate?: number; voiceURI?: string } = {}): Promise<TtsResult> {
  const myGen = gen;
  const job: Promise<TtsResult> = chain.then(() => (myGen === gen ? speakNow(text, lang, opts) : 'canceled'));
  chain = job.catch(() => undefined);
  return job;
}

async function speakNow(text: string, lang: TtsLang, opts: { rate?: number; voiceURI?: string }): Promise<TtsResult> {
  if (!synth) return 'unsupported';
  if (synth.speaking || synth.pending) { synth.cancel(); await sleep(100); } // iOS ≤26: speak() right after cancel() could be lost
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;                                           // always set, even with an explicit voice
  const v = pickVoice(lang, opts.voiceURI);
  if (v) u.voice = v;
  u.rate = Math.min(1.4, Math.max(0.5, opts.rate ?? 1));   // WebKit: 1 → AV 0.5; ≥2 saturates
  alive.add(u);
  return new Promise<TtsResult>(resolve => {
    let done = false;
    let watchdog: ReturnType<typeof setTimeout> | undefined;
    const finish = (r: TtsResult) => {
      if (done) return;
      done = true; finishCurrent = null; alive.delete(u); clearTimeout(watchdog); resolve(r);
    };
    finishCurrent = finish;                                // lets stopTts() settle this job immediately
    u.onend = () => finish('end');
    u.onerror = e => finish(e.error === 'canceled' || e.error === 'interrupted' ? 'canceled' : 'error');
    const msPerChar = lang === 'ja-JP' ? 170 : 75;
    watchdog = setTimeout(() => { synth.cancel(); finish('timeout'); }, 2000 + (2 * text.length * msPerChar) / u.rate);
    synth.speak(u);
    // outside a gesture iOS drops the utterance silently (no events) → caller shows a ▶ button
    setTimeout(() => { if (!done && !synth.speaking && !synth.pending) finish('blocked'); }, 500);
  });
}
```

### 2. Speech recognition (`webkitSpeechRecognition`) on iOS

**Finding:**
- **Verified: API shape.** Only the prefixed `webkitSpeechRecognition` exists (IDL `InterfaceName=webkitSpeechRecognition`, `SecureContext`; Safari 26 restricted it to secure contexts). It shipped on iOS 14.5 and is disabled in Lockdown Mode. WebKit drives `SFSpeechRecognizer` for the `lang` locale with `taskHint = dictation`. It sets `requiresOnDeviceRecognition = YES` when the locale supports on-device recognition (otherwise Apple's servers are used, i.e. the network). `interimResults` maps to partial results, and confidence is the maximum segment confidence. In non-continuous mode WebKit stops after the first final result (260889@main). Errors seen in practice: `aborted` ("No speech detected"), `audio-capture` ("Source is stopped/muted"), `service-not-allowed`.
- **Verified: permissions.** There is a per-site prompt, "Allow "<host>" to capture your audio and use it for speech recognition?" (WebKit MediaPermissionUtilities). Siri/Dictation must be enabled on the device: in bug 225298, turning on Dictation fixed the failure.
- **Verified: standalone history.** In 2021 a WebKit engineer said "SpeechRecognition API is not available in SafariViewController and web apps added to Home Screen for now" (bug 225298, closed RESOLVED/LATER). In Nov 2026 caniuse merged an update (PR 7609) saying `webkitSpeechRecognition` returns results in standalone Home Screen apps on iOS 26.6–27.2 (undocumented), based on bugs 321436, 326069 and 331739. Late-2026 projects still report dead recognizers in standalone apps (fitbod #469: no `onresult`/`onerror`/`onend` after `start()`; Jarvis #944 moved voice input back into Safari).
- **Verified: iOS 27 regression.** "SpeechRecognition only works once per tab, and subsequent sessions receive silent audio". Later sessions fire `start` and `audiostart`, then get silence and `aborted: No speech detected`. One log had 18 successful sessions out of 76. The bug affects Safari and Home Screen apps on iOS 27.0–27.2.1 (bug 326069). Bug 321436 c5 reproduced the same pattern on iOS 27.3 beta 1, and iOS 26.1 was not affected. It was **fixed in WebKit main as 330147@main on 2026-12-14, the same day iOS 27.3 shipped**, and the 27.3 notes contain no speech items. **Inference:** the fix arrives in a later 27.x. Related open bugs:
  - 321436: the original iOS 26.6 report says recognition hangs with no `result`, `error` or `end` after an `<audio>`/`<video>` element has played. iOS 27 comments describe deaf second sessions that recover only after 45–90 s or 1–2 min idle, or a force-quit.
  - 331739: `audio-capture` errors after `stop()`/`abort()` or switching apps.
- **Verified: reporter workaround (bug 321436 comments 7–9).** On iOS 27.0.1 (Safari) and iPadOS 27.2.1 (standalone), later sessions worked only when *both* of these held:
  1. A short `speechSynthesis` phrase is spoken right before each session, and `start()` is called immediately in that utterance's `end` handler, with `continuous=false`.
  2. Sessions are never cut with `stop()` or `abort()`; they must end on their own.

  Either condition alone did not help. Creating a fresh recognizer per session helped in one report (321436 c2) but not in others (326069).
- **Verified: keyboard dictation is unaffected.** "Keyboard dictation kept working while the Web Speech API was silent" (bug 326069). A reporter's mitigation: stop the session if no speech starts within about 5.5 s and offer keyboard dictation. Given the 321436 finding that `stop()`/`abort()` itself poisons later sessions, prefer a UI-only timeout.
- **Verified:** "Web Speech recognition and getUserMedia cannot coexist": a concurrent mic track gets muted (bug 321436 c2).

**Confidence:** High on the API facts and the iOS 27.0–27.3 regression (source code plus several reports and a landed fix). Medium on whether standalone recognition works on the user's exact iOS build. **Not reliable enough to be the only way to check a "say this sentence" answer in Dec 2026.**

**Sources:**
- https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/speech/SpeechRecognition.idl · https://github.com/WebKit/WebKit/blob/main/Source/WebCore/Modules/speech/cocoa/WebSpeechRecognizerTask.mm · https://github.com/WebKit/WebKit/blob/main/Source/WebKit/UIProcess/Cocoa/MediaPermissionUtilities.mm · https://commits.webkit.org/260889@main
- https://bugs.webkit.org/show_bug.cgi?id=225298 · https://bugs.webkit.org/show_bug.cgi?id=326069 · https://bugs.webkit.org/show_bug.cgi?id=321436 · https://bugs.webkit.org/show_bug.cgi?id=331739
- https://github.com/Fyrd/caniuse/pull/7609 · https://github.com/tilluskc1/fitbod/issues/469 · https://github.com/Benny3840RG/Jarvis/pull/944 · https://firt.dev/ios-14.5/

**Recommendation for Lang Master:**
- Make **record-and-compare with self-rating** ("완벽 / 거의 / 다시") the core speaking exercise, as in §3.
- Offer **"말하고 자동 채점 (베타)"** only when a runtime self-test passes. Turn it off by default on iOS 27.0–27.3, and re-enable it once a WebKit fix ships (check bugs 326069 and 218815).
- Implementation:
  - Create a new instance per attempt with `continuous=false`, `interimResults=true`, `maxAlternatives=3`, and `lang` set to 'en-US' or 'ja-JP'.
  - Start only from a tap. Speak a short device-TTS cue ("Your turn." / 「どうぞ」) and call `start()` inside that utterance's `end` handler (the workaround above). Never start while TTS or a model clip is still playing.
  - Never hold a `getUserMedia` stream at the same time.
  - Never call `stop()` or `abort()`; let each session end on its own. Run a 6 s watchdog that only switches the UI to the fallback and ignores late results. Log deaf sessions for the diagnostics screen.
- **Fallback that works today: keyboard dictation.** Show a text field labelled "🎤 키보드의 마이크 버튼으로 말해 보세요". Japanese needs the Japanese keyboard enabled. Then compare with fuzzy matching. For Japanese, compare against both the kanji and kana forms stored in content. Show a diff and let the user confirm the result.

### 3. Microphone recording (`getUserMedia({audio})` + `MediaRecorder`) in standalone

**Finding:**
- **Verified: support.** `getUserMedia` works in Home Screen apps since iOS 13 and `MediaRecorder` since 14.5 (firt.dev). WebKit records **MP4 with AAC** (`audio/mp4`; WebKit blog). WebM support was added in Safari 18.4, and ALAC/PCM-in-MP4 in Safari 26. Safari 26.2 fixed spurious `error` events when a recorder is stopped right after track changes. Safari 27.2 fixed `getUserMedia()` audio failing permanently with `NotAllowedError` after the system audio service resets.
- **Verified: permission re-prompts.** "Home Screen web apps ask for camera/microphone permission again on every launch". The grant lasts for the current launch only, and Home Screen apps have no equivalent of Safari's per-site "Allow" setting (bug 327237, filed 2026-10-12 against iOS 26/27, NEW). The reporter's only workaround is to allow the microphone for *all* websites in Safari's settings, which gives up per-site protection. The older hash-navigation reset (bug 215884) is resolved. WebKit engineers have described the iOS default as follows:
  - There is no re-prompt while capture is ongoing (up to 24 h), and a prompt can come after one minute of inactivity (bug 215884, 2021-01-12).
  - "Permission is kept even if not capturing for 1 minute on iOS by default" (Youenn Fablet, bug 236219).
  - The 327237 reporter says permission holds within a launch.

  **Inference:** a recording started more than 1 minute after the previous one may prompt again. Test it.
- **Verified: playback degrades while capturing.** `getUserMedia` switches the audio session to *play-and-record*, so Web Audio and media elements play quieter (bug 236219, still reproduced on iOS 26.4). After the stream is released, output can stay on the **earpiece** (bug 295889, iOS 18, NEW). On iOS 27.0–27.0.1, playback crackles while an echo-cancelled mic is open; with echo cancellation off it is clean but goes to the receiver at low volume. iOS 26.2 was clean, and the reporter says the crackle is gone on 27.2 (bug 326286).
- **Verified:** On iOS 27 (reported on 27.0–27.2; assume 27.3 too), TTS during capture mutes the mic track permanently (bug 218815; see §1).

**Confidence:** High for support and MIME type; high for the per-launch prompt (iOS 26–27). Audio-routing details are medium, since they vary by iOS version and with AirPods.

**Sources:** https://webkit.org/blog/11353/mediarecorder-api/ · https://firt.dev/notes/pwa-ios/ · https://developer.apple.com/documentation/safari-release-notes/safari-18_4-release-notes · https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes · https://developer.apple.com/documentation/safari-release-notes/safari-27_2-release-notes · https://bugs.webkit.org/show_bug.cgi?id=327237 · https://bugs.webkit.org/show_bug.cgi?id=215884 · https://bugs.webkit.org/show_bug.cgi?id=236219 (Youenn Fablet comments) · https://bugs.webkit.org/show_bug.cgi?id=295889 · https://bugs.webkit.org/show_bug.cgi?id=326286 · https://bugs.webkit.org/show_bug.cgi?id=218815

**Recommendation for Lang Master:** run shadowing as **strictly sequential phases**:
1. **Listen.** Play the model clip; the mic is closed.
2. **Record.** Tap ⏺, then `getUserMedia({audio:true})`. Pick the MIME type with `['audio/mp4','audio/webm;codecs=opus',''].find(t => !t || MediaRecorder.isTypeSupported(t))`, auto-stop after 15 s, and call `track.stop()` on all tracks right after `onstop`.
3. **Compare.** Play the model, then the recording, with an A/B toggle.

Further rules:
- Never run TTS or the recognizer while recording.
- If a track fires `mute`, re-acquire the stream.
- Within one shadowing set (5–10 sentences back to back) the gaps between takes are usually under a minute, so stopping tracks after each take should not re-prompt; verify on device. If it does re-prompt, a fallback is:
  - Keep one stream open for the whole set.
  - While it is open, play only pre-generated clips (no TTS), and accept quieter playback.
  - Stop the stream when the set ends.
- Ask for the mic in the context of the first speaking exercise, and tell the user once: "홈 화면 앱은 실행할 때마다 마이크 허용을 다시 물어요". If the prompt is too annoying, the user can set Safari's microphone setting to 허용 for all websites (a reported workaround with a privacy cost; verify it covers Home Screen apps).
- Keep recordings only in memory, as `URL.createObjectURL(blob)` revoked on exit. At most, keep the last recording per sentence in IndexedDB. Don't sync or upload anything.
- If audio stays on the earpiece after recording, try toggling `navigator.audioSession.type = 'playback'` and then back to `'auto'` (a reporter-suggested workaround; unverified). Otherwise suggest earphones.

### 4. Storage durability and backup for an installed PWA

**Finding:**
- **Verified: storage policy (Safari 17+).**
  - A standalone Home Screen app gets the same quotas as the browser: up to ~60% of disk per origin and 80% overall.
  - Eviction is per origin, least-recently-used first. It happens when quota is exceeded, under storage pressure, or after inactivity under ITP.
  - "Persistent mode" origins are excluded from eviction. `persist()` is granted by heuristics "like whether the website is opened as a Home Screen Web App".
  - `estimate()` works. The policy covers localStorage, IndexedDB, Cache API, service worker registrations and the File System API.
  - Sources: WebKit blog "Updates to Storage Policy"; firt.dev lists persistent storage since iOS 15.2 and Storage quota since iOS 17. Safari 27.3 adds `QuotaExceededError` as a `DOMException` subclass.
- **Verified: the 7-day cap.** It counts *days of Safari use*: "Web applications added to the home screen are not part of Safari and thus have their own counter of days of use … We do not expect the first-party in such a web application to have its website data deleted" (WebKit, 2020). J. Wilander (2022): for the main domain of a Home Screen app, server-set cookies and HTML storage "should not be deleted"; only JavaScript-set cookies are capped at 7 days (bug 237350).
- **Verified: separation.** Home Screen apps have "separate cookies and storage from the browser" (WWDC23; firt.dev "Storage shared with Browser ❌"). Data created in Safari before installing does not appear in the app.
- **Medium confidence:** deleting the Home Screen icon deletes that app's data (third-party guides; not stated by Apple).
- **Verified: localStorage limits.** About 5 MiB per origin, synchronous (MDN).
- **Verified: Safari IndexedDB fixes.** 26.5 fixed connections that broke until reload; 27.0 fixed a version-0 DB after an aborted upgrade; 27.3 fixed a failed `put()` on a unique index deleting the existing record. **Inference:** older iOS builds have IDB edge bugs, so keep transactions simple.
- **Verified: downloads in standalone are broken.** A blob `<a download>` in an installed PWA "no longer works at all", or shows a preview (bug 275288, moved to the Safari UI team). `<a download>` or `Content-Disposition: attachment` shows an "Open in …" splash that blocks navigation until the user force-quits the app (bug 290847, NEW, seen on iOS 16.7 and 18.4).
- **Verified: Web Share with files.** WebKit's `canShare()` accepts any non-empty `files` list with **no MIME allowlist**. `share()` requires **and consumes** transient activation (Navigator.cpp). Sharing files (`canShare`/`share` with `files`) has been supported since iOS 14 (caniuse). User activation lasts "a few seconds, maybe", and `share()` is an activation-consuming API (WebKit User Activation post).
- **Verified, plus inference:** GitHub Pages project sites are served at `http(s)://<owner>.github.io/<repositoryname>` (GitHub docs). Every project site under the account therefore shares one origin, and with it quota, eviction, `persist()` and localStorage keys.

**Confidence:** High for the policy, the separation and the broken downloads. Medium for the icon-deletion behaviour and for long-term durability in practice.

**Sources:** https://webkit.org/blog/14403/updates-to-storage-policy/ · https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/ · https://bugs.webkit.org/show_bug.cgi?id=237350 · https://developer.apple.com/videos/play/wwdc2023/10120/ · https://firt.dev/notes/pwa-ios/ · https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria · https://bugs.webkit.org/show_bug.cgi?id=275288 · https://bugs.webkit.org/show_bug.cgi?id=290847 · https://github.com/WebKit/WebKit/blob/main/Source/WebCore/page/Navigator.cpp · https://webkit.org/blog/13862/the-user-activation-api/ · https://progressivewebapps.com/platforms/ios-safari/ · https://caniuse.com/mdn-api_navigator_canshare_data_files_parameter · https://docs.github.com/en/pages/getting-started-with-github-pages/about-github-pages · Safari release notes 17.4/26.5/27/27.3

**Recommendation for Lang Master:**
- **Where data lives.** Store SRS cards, review logs and progress in **IndexedDB** via Dexie or idb, namespaced `lang-master`, with a `schemaVersion` and idempotent migrations. Keep only tiny settings and `lastBackupAt` in localStorage. Write after every answer, not on unload.
- **On the first standalone launch:**
  - Call `navigator.storage.persist()` and show `persisted()` and `estimate()` in 설정 › 데이터.
  - Detect standalone mode with `matchMedia('(display-mode: standalone)').matches || navigator.standalone`.
  - If the app runs in a Safari tab, show "홈 화면에 추가 후 사용하세요 (Safari와 저장소가 분리됩니다)".
- **Backup.** Build the JSON `File` when the Backup screen opens, *before* the tap. In the tap handler, call `navigator.share({files:[file]})` with no `await` first, so the user can save to Files, iCloud Drive or Notes. Add a separate "JSON 복사" button that uses `clipboard.writeText`. Restore through `<input type="file" accept=".json,application/json">` or a paste box. If the last backup is more than 7 days old, show a reminder banner. Optionally gzip with `CompressionStream`.
- **Never** use `<a download>` in standalone mode.
- Warn: "앱 아이콘을 삭제하면 학습 기록도 삭제됩니다. 먼저 백업하세요."

```ts
let prepared: File | null = null;
export async function prepareBackup() {                 // when the Backup screen mounts
  const data = await exportAll();                       // {schemaVersion, exportedAt, cards, reviews, settings}
  prepared = new File([JSON.stringify(data)], `lang-master-backup-${new Date().toISOString().slice(0, 10)}.json`,
    { type: 'application/json' });
}
export function onShareBackupTap() {                    // click handler — no await before share()
  if (!prepared || !navigator.canShare?.({ files: [prepared] })) return showCopyFallback();
  navigator.share({ files: [prepared], title: 'Lang Master 백업' })
    .then(markBackedUp)
    .catch(e => { if (e.name !== 'AbortError') showCopyFallback(); });
}
```

### 5. Service workers on iOS PWAs: quota, updates, vite-plugin-pwa config

**Finding:**
- **Verified: support.** Service workers and Cache Storage on iOS since 11.3, Navigation Preload since 15.4, and the Static Routing API since 27.0. Background Sync, Periodic Sync and Background Fetch are not supported (firt.dev; Safari 27 notes). Cache Storage counts toward the origin quota from §4. The old fixed "50 MiB" Cache API quota (WebKit 2018) no longer applies. Safari 26.6/27.0 now unregister registrations whose main script is missing.
- **Verified: the update mechanics we rely on.**
  - `updateViaCache` has been supported since iOS 15 (firt.dev).
  - vite-plugin-pwa's default `registerType` is **prompt**. `registerSW({onNeedRefresh,onOfflineReady})` exposes `updateSW()`, which reloads into the new SW. `cleanupOutdatedCaches` defaults to on. The recommended periodic check is `onRegisteredSW(swUrl, r)`: fetch `swUrl` with `cache:'no-store'`, then `r.update()`.
  - Workbox requests revisioned precache entries with `cache: 'reload'` (PrecacheController source).
  - GitHub Pages serves everything with `Cache-Control: max-age=600` (observed 2026-12-22). That is harmless for Workbox's revisioned or hashed assets.
- **Verified: media in the cache.** Media must be cached ahead of time; runtime caching of streamed media "won't work". Serving media from a service worker needs `RangeRequestsPlugin`, `CacheableResponsePlugin({statuses:[200]})` and `crossorigin` on the element (Workbox docs).
- **Inference (historical, with old reports):** iOS resumes a backgrounded standalone app without a navigation, so no update check runs until the app is killed (WebKit bug 199110, iOS 12 era; CRA reports). Hence the explicit `update()` on `visibilitychange`.
- **Verified: hosting limits.** GitHub Pages allows a published site of up to 1 GB and a soft limit of 100 GB/month bandwidth.

**Confidence:** High on mechanics and configuration. Medium on resume-without-update on current iOS (test it).

**Sources:** https://firt.dev/notes/pwa-ios/ · https://webkit.org/blog/14403/updates-to-storage-policy/ · https://webkit.org/blog/8090/workers-at-your-service/ · https://vite-pwa-org.netlify.app/guide/prompt-for-update.html · https://vite-pwa-org.netlify.app/guide/periodic-sw-updates.html · https://github.com/GoogleChrome/workbox/blob/v7/packages/workbox-precaching/src/PrecacheController.ts · https://developer.chrome.com/docs/workbox/serving-cached-audio-and-video · https://bugs.webkit.org/show_bug.cgi?id=199110 · https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits · Safari 26.6/27 release notes

**Recommendation for Lang Master:**
- Use `registerType:'prompt'`, not `autoUpdate`. An automatic reload could interrupt a lesson.
- Show the "새 버전이 있어요 · 업데이트" banner only on the Home tab. On tap: save progress, then `updateSW(true)`. If the user ignores it, the waiting SW activates on the next cold start.
- Precache only the app shell and content JSON. Keep `audio/**` out of the precache manifest.
- Use `HashRouter`, or no URL routing, to avoid GitHub Pages 404s.
- Inject `__APP_VERSION__` (git SHA and date) and show it in 설정 with a "업데이트 확인" button.

```ts
// vite.config.ts (excerpt)
VitePWA({
  registerType: 'prompt',
  injectRegister: false,
  manifest: {
    id: '/lang_master/', name: 'Lang Master', short_name: 'Lang Master', lang: 'ko',
    start_url: '/lang_master/', scope: '/lang_master/', display: 'standalone',
    background_color: '#FFFFFF', theme_color: '#FFFFFF',
    icons: [
      { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
      { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
      { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }, // ignored by iOS
    ],
  },
  workbox: {
    globPatterns: ['**/*.{js,css,html,json,svg,png,woff2,webmanifest}'],
    globIgnores: ['audio/**'],
    maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
    navigateFallback: 'index.html',
    cleanupOutdatedCaches: true,
  },
}) // with base: '/lang_master/'

// src/pwa.ts
import { registerSW } from 'virtual:pwa-register';
export const updateSW = registerSW({
  onNeedRefresh: () => appStore.setUpdateAvailable(true),
  onOfflineReady: () => toast('오프라인에서도 사용할 수 있어요'),
  onRegisteredSW(swUrl, r) {
    if (!r) return;
    let last = 0;
    const check = async () => {
      if (!navigator.onLine || r.installing || Date.now() - last < 30 * 60_000) return;
      last = Date.now();
      try { if ((await fetch(swUrl, { cache: 'no-store' })).ok) await r.update(); } catch { /* offline */ }
    };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    check();
  },
});
```

### 6. Manifest, iOS meta tags, layout and CJK rendering

**Finding:**
- **Verified: install.** Since iOS 26, every site added to the Home Screen opens as a web app by default (an "Open as Web App" toggle, on by default). A manifest is not required, but its icons are used if defined (WebKit Safari 26 post).
- **Verified: manifest fields on iOS.**
  - Supported: `name`, `short_name`, `scope`, `display` (`standalone`/`browser`; `fullscreen` falls back to standalone and `minimal-ui` to browser), `start_url`, `icons` (15.4+), `id` (16.4+), `theme_color` (15+).
  - **Not supported:** `background_color`, `orientation`, `lang`, `dir`, `shortcuts` (macOS only).
  - Maskable and monochrome purposes are recognised but ignored. SVG manifest icons work since 26.0.
  - Source: firt.dev, updated 2026-10-13.
- **Verified: icons.** `apple-touch-icon` overrides manifest icons, and 180×180 is the practical size (60 pt @3x). iOS 26 Clear/Tinted Home Screen appearances render PWA icons poorly, and there is no documented dark or tinted variant (Apple forum).
- **Verified: splash screens.** The only way to define one is `apple-touch-startup-image`, with one image per device screen size and orientation. "Startup images only work if the `apple-mobile-web-app-capable` meta tag is present", although that meta is "unnecessary for opening as an app since 26.0" (firt.dev). Without a startup image the launch animation shows white (web.dev; possibly written before iOS 26). Data or blob URLs stopped working in 17.6.1 and 18 (bug 280262), so use real PNG files.
- **Verified: status bar.**
  - `apple-mobile-web-app-status-bar-style` is deprecated in favour of `theme-color` (since 15).
  - `black-translucent` "is still the only way to get a fullscreen app" (firt.dev): content draws under the status bar, so the page must pad with `env(safe-area-inset-*)` itself. Developers report the effect was lost for some apps after iOS 26.1 (Glide forum; WebKit reports).
  - **iOS 26–27 standalone geometry bugs:** `visualViewport` can be shorter than the screen, leaving an unpaintable strip, and the only workaround is painting `html`/`body` (bug 313800, still present in 27.3). In landscape the app is laid out 59 pt short, and the reporter says the status-bar meta **at install time** decides which edge loses the space (bug 336512, Dec 2026). Safari 27.3 also fixed an "overly pronounced blur at the top of the screen" in Home Screen web apps.
- **Verified: layout aids.** Safari 27.3 added the viewport `interactive-widget` key (`resizes-visual` / `resizes-content` / `overlays-content`). `touch-action: manipulation` removes the double-tap-zoom delay (WebKit). Inputs with a rendered font size under 16px zoom the page on focus (well documented; e.g. S. Judis).
- **Verified (source code): CJK glyph forms.** WebKit's Cocoa font fallback calls `CTFontCreateForCharactersWithLanguageAndOption(…, description.usedLocale(), …)`, and system-ui descriptors are also created with `usedLocale()` (FontCacheCoreText.cpp). `usedLocale` comes from the element's `lang`. **Inference:** `lang="ja"` selects Japanese forms (Hiragino) for shared Han code points. Without it, a Korean-language iPhone may draw kanji with Korean-style glyphs. Test characters such as 直 骨 角 写 化 今.

**Confidence:** High for manifest support, install, icons and splash screens. High that `lang` feeds fallback (source), medium on the exact fonts. Medium for the iOS 27 geometry bugs (open reports).

**Sources:** https://webkit.org/blog/17333/webkit-features-in-safari-26-0/ · https://firt.dev/notes/pwa-ios/ · https://realfavicongenerator.net/blog/apple-touch-icon-is-180x180-pixels-but-is-that-still-true · https://developer.apple.com/forums/thread/787919 · https://web.dev/learn/pwa/enhancements · https://bugs.webkit.org/show_bug.cgi?id=280262 · https://bugs.webkit.org/show_bug.cgi?id=313800 · https://bugs.webkit.org/show_bug.cgi?id=336512 · https://developer.apple.com/documentation/safari-release-notes/safari-27_3-release-notes · https://webkit.org/blog/5610/more-responsive-tapping-on-iOS/ · https://www.stefanjudis.com/notes/mobile-safari-doesnt-zoom-into-form-inputs-with-minimum-16px · https://github.com/WebKit/WebKit/blob/main/Source/WebCore/platform/graphics/cocoa/FontCacheCoreText.cpp · https://developer.apple.com/videos/play/wwdc2023/10120/

**Recommendation for Lang Master:**
- Skip the status-bar-style meta (stay on the default rather than `black-translucent`) and use `theme-color`.
- Skip splash screens in v1, or generate per-device PNGs later. A white flash is acceptable with a light theme.
- Paint `html, body` with the app background. Use `min-height: 100dvh` and safe-area padding.
- Keep content text selectable so the user can use iOS 찾아보기/번역 on example sentences.
- Mark every Japanese span `lang="ja"`, English `lang="en"`, and the UI `lang="ko"`. Use `<ruby>` for furigana.

```html
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content">
  <meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)">
  <meta name="theme-color" content="#121212" media="(prefers-color-scheme: dark)">
  <meta name="apple-mobile-web-app-title" content="Lang Master">
  <meta name="apple-mobile-web-app-capable" content="yes"> <!-- optional on iOS 26+; required only for apple-touch-startup-image splashes -->
  <link rel="manifest" href="/lang_master/manifest.webmanifest">
  <link rel="apple-touch-icon" href="/lang_master/apple-touch-icon-180x180.png"> <!-- opaque PNG -->
  <title>Lang Master</title>
</head>
```
```css
html, body { background: var(--bg); overscroll-behavior: none; -webkit-text-size-adjust: 100%; }
#app { min-height: 100dvh; padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
button, [role="button"], a { touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
input, textarea, select { font-size: max(16px, 1rem); }
:lang(ko) { font-family: system-ui, -apple-system, "Apple SD Gothic Neo", sans-serif; }
:lang(ja) { font-family: "Hiragino Sans", "Hiragino Kaku Gothic ProN", system-ui, sans-serif; line-break: strict; }
:lang(en) { font-family: system-ui, -apple-system, sans-serif; }
rt { font-size: 0.55em; }
```

### 7. Notifications and badges

**Finding:**
- **Verified: Web Push.** It works only for web apps added to the Home Screen, after a permission request made in response to a tap, and uses APNs (WebKit 2023). Declarative Web Push (iOS 18.4) still requires *sending* a push message to the subscription (WebKit 2025). **Without a push server there are no notifications.**
- **Verified: no local or scheduled notification API.** Chrome ended Notification Triggers (`TimestampTrigger`) development, and WebKit never shipped it. Background Sync and Periodic Sync are ❌ on iOS. "Only a push message can open an installed PWA" (firt.dev).
- **Verified: badging.** `setAppBadge()`/`clearAppBadge()` work for Home Screen apps since 16.4. They can be called while the app is in the foreground (or handling a push). The badge is **displayed only after notification permission is granted**, which bundles badge permission (WebKit blog; WWDC23).
- **Inference:** without push, the badge only shows the state from the last time the app was open.

**Confidence:** High.

**Sources:** https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ · https://webkit.org/blog/16535/meet-declarative-web-push/ · https://developer.chrome.com/docs/web-platform/notification-triggers · https://firt.dev/notes/pwa-ios/ · https://developer.apple.com/videos/play/wwdc2023/10120/

**Recommendation for Lang Master:**
- Build no push infrastructure. The daily 07:30 Google Calendar reminder (already planned) is the reminder channel.
- An optional local alternative, not verified here: an iOS Shortcuts personal automation (Time of Day → Show Notification). It cannot deep-link into the web app.
- Optional badge: 설정 › "앱 아이콘 배지" calls `Notification.requestPermission()` from a tap. On `visibilitychange: hidden`, set the badge to the number of reviews due by tomorrow 07:30, and clear it when today's goal is met.

### 8. Web Audio sound effects (correct/incorrect chimes)

**Finding:**
- **Verified:** "Web Audio is treated as 'ambient' sound by iOS": it mixes with other audio, **obeys the mute switch** and stops when the page goes to the background. `<audio>`/`<video>` "will interrupt other (non-mixable) audio playback, and ignores the mute switch" (Jer Noble, bug 252746).
- **Verified:** `navigator.audioSession.type = 'playback'` keeps Web Audio audible with the switch on. Per Avenard (bug 237322) this works since iOS 17; the API arrived in 16.4. But 'playback' is exclusive: it "will pause other playback audio", and it applies to the whole page (MDN).
- **Verified:** Web Audio uses *sticky* activation (WebKit). iOS puts contexts into a non-standard `interrupted` state after backgrounding or locking, and they need `resume()` (MDN; bugs 273511, 281955 and 263627, still NEW in search results). TTS ducks Web Audio (bug 278598). Safari 27.2 fixed `decodeAudioData` rejecting valid AAC/M4A. Safari 26.2 fixed `<audio>` failing to play when a Home Screen app is reopened.

**Confidence:** High for the switch semantics. Medium for `interrupted` recovery on 27.x.

**Sources:** https://bugs.webkit.org/show_bug.cgi?id=252746 · https://bugs.webkit.org/show_bug.cgi?id=237322 · https://developer.mozilla.org/en-US/docs/Web/API/AudioSession/type · https://developer.mozilla.org/en-US/docs/Web/API/AudioContext/state · https://webkit.org/blog/13862/the-user-activation-api/ · https://bugs.webkit.org/show_bug.cgi?id=273511 · https://bugs.webkit.org/show_bug.cgi?id=281955 · https://bugs.webkit.org/show_bug.cgi?id=263627 · https://bugs.webkit.org/show_bug.cgi?id=278598 · Safari 26.2 / 27.2 release notes

**Recommendation for Lang Master:**
- Play SFX through one `AudioContext`, created or resumed in the first `click`, with short WAV/AAC chimes decoded once.
- Leave `audioSession.type` on `auto`, so the chimes respect the silent switch and don't stop the user's music.
- Play **pronunciation clips with a reused `HTMLAudioElement`** so they are audible even in silent mode.
- Order: chime, then wait about 250 ms, then voice. Never overlap with TTS.
- On `visibilitychange` back to visible, and on the next tap, call `ctx.resume()` if `state !== 'running'`.
- Optional setting "무음 모드에서도 효과음" sets `audioSession.type='playback'` during lessons only, with a warning that it pauses music.

### 9. Clipboard, opening claude.ai / the Claude app, and `navigator.share` from standalone

**Finding:**
- **Verified: clipboard.** The async Clipboard API needs a secure context, and writes "must be triggered during a user gesture" (WebKit 2020). Clipboard is ✅ in Home Screen apps. Safari 27.2 and 27.3 fixed cases where a copy **failed on the first attempt** because transient activation was discarded or consumed. **Inference:** keep a manual-copy fallback on older iOS. Activation-*consuming* APIs include `share()`, `Notification.requestPermission()` and, since Safari 27, `window.open()`.
- **Verified: out-of-scope links.** "In Home Screen web apps on iOS, links outside the scope will open in Safari View Controller" (WWDC23). That in-app view does **not** share Safari's cookies ("every site asked for a login": ovis PR #4613). The undocumented `x-safari-https://…` scheme opens the URL in real Safari from a Home Screen app on iOS 17+ (verified by that project on iOS 17.6.1 and the iOS 27 Simulator; does not work on iOS 16).
- **Verified: Claude links.**
  - claude.ai's `apple-app-site-association` (fetched 2026-12-22) lists `/new`, `/chat/<uuid>` and `/project/<uuid>` as universal links for `Q6L2SF6YDW.com.anthropic.claude`.
  - Universal links are generally **not** followed for loads inside SFSafariViewController or programmatic loads (openradar 32840565; vendor docs). So whether a tap in the PWA opens the Claude app is uncertain.
  - Anthropic documents `claude://claude.ai/new?q=…` for **Claude Desktop**: it only prefills, never auto-sends, and truncates at about 14,000 characters.
  - The mobile apps "respond to the `claude://` URL scheme", but only Claude Code routes are documented (`claude://code/new?q=` with `prompt` as an alias). Chat prefill on mobile is undocumented.
  - The web `claude.ai/new?q=` behaviour changed in Oct 2025 (it stopped auto-submitting, per a user report). Treat prefill as a bonus.
- **Verified: share.** `navigator.share({text,url})` works in standalone mode (Web Share has been available since iOS 12; firt.dev) and consumes activation.

**Confidence:** High for clipboard rules and Safari View Controller behaviour. Low for which Claude-link variant prefills on the user's iPhone, which must be tested.

**Sources:** https://webkit.org/blog/10855/async-clipboard-api/ · https://webkit.org/blog/13862/the-user-activation-api/ · Safari 27 / 27.2 / 27.3 release notes · https://developer.apple.com/videos/play/wwdc2023/10120/ · https://github.com/devswha/ovis/pull/4613 · https://claude.ai/.well-known/apple-app-site-association · https://openradar.appspot.com/32840565 · https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link · https://support.claude.com/en/articles/14898120-open-the-claude-mobile-app-with-a-link · https://github.com/anthropics/claude-code/issues/8827 · https://firt.dev/notes/pwa-ios/

**Recommendation for Lang Master:** a "Claude에게 묻기" sheet:
1. Show the generated prompt, capped at about 1,800 characters, in a read-only box.
2. Copy it inside the tap.
3. Navigate to the user's chosen target:
   - **Claude 앱** → `claude://claude.ai/new?q=…`
   - **Safari** → `x-safari-https://claude.ai/new?q=…`
   - **앱 안에서** → `https://claude.ai/new?q=…`
4. Show a toast: "프롬프트가 복사됐어요 — 비어 있으면 붙여넣기 하세요".
5. Remember which target worked. Also offer a 공유 button (`navigator.share({text})`) in case the Claude app appears in the share sheet.

```tsx
// Render REAL links: iOS then sees a genuine user-initiated navigation (best chance for universal links / app
// switch). The click handler only starts the clipboard write (clipboard does not consume activation) and does
// NOT preventDefault, so the link's own navigation still happens.
function ClaudeLinks({ prompt }: { prompt: string }) {
  const q = encodeURIComponent(prompt);
  const copy = () => { navigator.clipboard?.writeText(prompt).catch(() => showManualCopy(prompt)); };
  return (
    <>
      <a href={`claude://claude.ai/new?q=${q}`} onClick={copy}>Claude 앱에서 열기</a>       {/* undocumented on mobile → test */}
      <a href={`x-safari-https://claude.ai/new?q=${q}`} onClick={copy}>Safari에서 열기</a> {/* undocumented, iOS 17+ */}
      <a href={`https://claude.ai/new?q=${q}`} onClick={copy}>앱 안에서 열기</a>            {/* in-app sheet, separate login */}
    </>
  );
}
```
When the user comes back, keep the prompt box and a "복사" button visible, in case the clipboard write did not finish before iOS switched apps.

### 10. Audio strategy: device TTS vs pre-generated neural TTS (Kokoro-82M, VOICEVOX, Piper)

**Finding:**
- **Verified: device TTS ceiling.** Web content gets only compact system voices (§1). Apple's own commit says WebKit "can only use these compact voices". **Inference:** these voices are intelligible but clearly synthetic. That is weak for (a) an upper-intermediate learner studying natural native prosody and (b) a Japanese beginner who imitates pitch accent while shadowing. Kanji reading and pitch-accent errors are also possible. Device TTS is acceptable for vocabulary drills, dynamic content and as an offline fallback.
- **Verified: Kokoro-82M.**
  - License: **Apache-2.0** weights; repo Apache-2.0. Trained "exclusively on permissive/non-copyrighted audio".
  - v1.0 (2025-01-27) has 8 languages and 54 voices.
  - English voice grades: **af_heart A**, af_bella A−, af_nicole B−, bf_emma B− (en-GB).
  - **Japanese voice grades: jf_alpha C+, jf_gongitsune C, jf_tebukuro C, jf_nezumi C−, jm_kumo C−**, with little training data. Several JP voices come from CC BY sources and need attribution.
  - Japanese G2P is misaki with pyopenjtalk and full unidic.
  - **Verdict: excellent for English, not recommended for Japanese.**
- **Verified: VOICEVOX.**
  - Free for commercial and non-commercial use. A **credit showing VOICEVOX was used is required**, the terms of each voice library or character take priority, and morphing uses the stricter terms.
  - Prohibited: redistributing the software, reverse engineering, and acts that harm the creators or third parties. If you let others use the audio, you must oblige them to follow the terms.
  - Credit can be dropped only with a paid licence.
  - **Inference / general reputation:** the most natural free Japanese option. It runs as a local engine (Docker or CPU) with `audio_query`, then `synthesis`, and supports accent editing and a user dictionary. Some characters sound anime-like, so audition calm voices. The typical credit format is "VOICEVOX:<キャラ名>"; confirm it in the chosen character's terms.
- **Verified: Piper.**
  - The original repo was archived 2025-10-06. Development moved to **OHF-Voice/piper1-gpl (GPL-3.0)**. **Inference:** the GPL covers the software, not the audio you generate with it; each voice's own licence governs the audio.
  - **v1.7.0 (2026-08-15) added a Japanese phonemizer** using OpenJTalk (pyopenjtalk-plus) with pitch accent. Latest version is v1.9.2 (2026-12-15).
  - Japanese voices: `ja_JP-kokoro-medium` (CC0 LibriVox data, 22.05 kHz; unrelated to Kokoro-82M) and `ja_JP-hi_fi_captain-medium` (**CC BY-NC-SA 4.0**).
  - English: many voices, each with its own licence. Examples: `en_GB-cori-high` (public-domain LibriVox), `en_GB-alba` (CC BY 4.0), `en_US-libritts_r` (CC BY 4.0); `en_US-ryan` and `hfc_*` are CC BY-NC-SA.
  - Model files are about 63–79 MB (medium) and up to about 137 MB (high), per voices.json. They are needed only at build time, never on the phone. **Inference:** quality is a step below Kokoro for English, and JP "medium" is serviceable. Fast and light, so a fine fallback generator.
- **Computed: size budget.**
  - Assumptions: AAC-LC mono 24 kHz at 32 kbps is about 4 KB/s. Average EN sentence 4.5 s and JA 2.5 s, each plus 0.3 s padding, split 50/50 (about 3.8 s per sentence on average).
  - Per sentence: about **15 KB at 32 kbps** (11 KB at 24 kbps).
  - **3,000 sentences ≈ 46 MB** (34 MB at 24 kbps); **6,000 ≈ 91 MB** (68 MB). Add about 8 MB per 2,000 vocabulary clips (~1 s each).
  - This is well within the iOS quota (§4) and GitHub Pages limits (1 GB site, 100 GB/month soft). It is too big to precache at install time.

**Confidence:** High for licences and grades (primary pages). Medium for subjective quality judgements (listen before committing). The size maths depends on the stated assumptions.

**Sources:** https://huggingface.co/hexgrad/Kokoro-82M · https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md · https://github.com/hexgrad/misaki · https://github.com/hexgrad/kokoro · https://voicevox.hiroshiba.jp/term/ · https://voicevox.hiroshiba.jp/qa/ · https://github.com/rhasspy/piper · https://github.com/OHF-Voice/piper1-gpl · https://github.com/OHF-Voice/piper1-gpl/releases · https://huggingface.co/rhasspy/piper-voices (voices.json and per-voice MODEL_CARDs) · https://commits.webkit.org/262117@main · https://developer.chrome.com/docs/workbox/serving-cached-audio-and-video · https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits

**Recommendation for Lang Master:** use a **hybrid**.
- **Model audio.**
  - Pre-generate audio for all curriculum sentences, dialogues and key vocabulary.
  - Japanese: **VOICEVOX**, one calm female and one calm male voice for dialogues. Use a `speedScale` of about 0.9 for early units. Spot-check 10% for pitch accent and readings, and fix them with the user dictionary or `ttsText`.
  - English: **Kokoro-82M**, af_heart or af_bella for US and bf_emma for UK. Keep a respelling map for acronyms and jargon (GPU, SRAM, ICLR …).
- **Build pipeline** (a Claude Code script run locally):
  - Generate WAV.
  - Run `ffmpeg loudnorm` to about −16 LUFS, trim silence, and add 120 ms padding.
  - Encode with `-ac 1 -ar 24000 -c:a aac -b:a 32k` to `.m4a`.
  - Use content-hashed filenames, `sha1(text|voice|params)`, so unchanged clips never change and git doesn't bloat.
  - Store `{file, dur, voice}` in the content JSON.
- **Credits screen:** "VOICEVOX:<キャラ名>", Kokoro-82M (Apache-2.0), and any CC BY attributions. Also show the VOICEVOX credit as a small label next to the audio player.
- **Hosting means distribution.** GitHub Free publishes Pages only from public repositories, and a published site is public; private Pages needs an organization on GitHub Enterprise Cloud (GitHub docs). So every clip is publicly downloadable. Use only voices whose terms allow that:
  - VOICEVOX, with credit and within the chosen character's terms. Its terms also require that anyone you let use the audio follows the same terms.
  - Kokoro, under Apache-2.0, crediting the CC BY voices.
  - Piper CC0, public-domain or CC BY voices.
  - Avoid NC/SA voices such as `hi_fi_captain`, `ryan` and `hfc_*`.
- **Delivery.**
  - Download per unit with a progress bar (`cache.add` per file), triggered on unit open plus prefetching of the next unit. Evict old units LRU if `estimate()` runs high.
  - Play by reading the Cache Storage response, turning it into a Blob URL, and loading it into the reused `<audio>`. This avoids SW Range-request issues; the alternative is the Workbox `RangeRequestsPlugin`.
  - Unlock the reused element on the first tap.
  - For slow mode, use `playbackRate` 0.8 (pitch preserved) instead of separate files.
  - If a clip is missing or offline, fall back to device TTS.

```ts
const CACHE = 'lm-audio-v1';
const player = new Audio();             // one reused media element: audible even with the silent switch on
let blobUrl: string | null = null;

/** Call from the first click (capture phase), together with the TTS and AudioContext unlocks. */
export function unlockPlayer(silentClipUrl: string) {     // e.g. a precached 0.2 s silent .m4a
  player.src = silentClipUrl;
  player.play().catch(() => {});
}

export async function downloadUnit(paths: string[], onProgress: (done: number) => void) {
  const cache = await caches.open(CACHE);
  let done = 0;
  for (const p of paths) {                                 // sequential: gentle on GitHub Pages and memory
    if (!(await cache.match(p))) await cache.add(p);       // content-hashed names never go stale
    onProgress(++done);
  }
}

/** Resolves when playback ENDS, so lesson steps can be sequenced (chime → clip → record). */
export async function playClip(path: string, rate = 1): Promise<void> {
  const cache = await caches.open(CACHE);
  let res = await cache.match(path);
  if (!res) { res = await fetch(path); if (res.ok) await cache.put(path, res.clone()); }
  if (!res.ok) throw new Error('clip-unavailable');        // caller falls back to tts.speak()
  if (blobUrl) URL.revokeObjectURL(blobUrl);
  blobUrl = URL.createObjectURL(await res.blob());         // blob URL: no SW Range-request handling needed
  player.src = blobUrl;
  player.defaultPlaybackRate = player.playbackRate = rate; // 0.8 = slow mode, pitch preserved
  const ended = new Promise<void>((ok, fail) => {
    player.onended = () => ok();
    player.onerror = () => fail(new Error('clip-error'));
  });
  await player.play();
  return ended;
}
```

---

## Recommendations (prioritized)
1. **Pre-generated audio first, device TTS as fallback.** Japanese from VOICEVOX (with credit), English from Kokoro-82M (af_heart/af_bella/bf_emma). AAC 32 kbps mono `.m4a` with content-hashed names, plus a `ttsText` override field in the content schema. Download per unit into Cache Storage and play through Blob URL → reused `<audio>`.
2. **Ship the defensive `tts.ts` wrapper (§1)**: async voice loading, a name-based picker with Eloquence/novelty exclusion and a "lang-only" fallback, unlock on first tap, a serial queue with cancel+100 ms, watchdog and "blocked" detection, cancel on hide, and rate clamped to 0.5–1.4. Add a Settings voice picker with preview.
3. **Make record-and-compare the core speaking exercise.** Listen → record (`audio/mp4`, 15 s cap) → stop tracks → compare, then self-rate. Never run TTS or recognition while the mic is open. Tell the user about the per-launch mic prompt.
4. **Speech recognition only as an opt-in "자동 채점(베타)"**, behind a runtime self-test and off by default on iOS 27.0–27.3. Use the reported workaround: a TTS cue, then `start()` in its `end` handler, `continuous=false`, never `stop()`/`abort()`, and a 6 s watchdog that only switches the UI. Keyboard-dictation fallback with fuzzy compare. Re-check bugs 326069 and 218815 when iOS 27.4 ships.
5. **Data safety.** IndexedDB (Dexie) with schema migrations, write-through after every answer, `persist()` on the first standalone launch, a status panel, a pre-built JSON `File` shared via the share sheet, a clipboard fallback, file or paste import, and a weekly backup reminder. Never use `<a download>`. Show an "install first" onboarding message and a "back up before deleting the icon" warning. Namespace everything, because the github.io origin is shared.
6. **Service worker.** vite-plugin-pwa `registerType:'prompt'`, `update()` on `visibilitychange` (throttled), an update banner on the Home tab only, shell and JSON precache only (`globIgnores: ['audio/**']`), `HashRouter`, `base:'/lang_master/'`, and the version shown in Settings.
7. **Head, meta and CSS.** As in §6: `viewport-fit=cover` (+ `interactive-widget`), `theme-color`, a 180×180 opaque apple-touch-icon, no `black-translucent`, painted `html`/`body`, `100dvh`, safe-area padding, inputs of at least 16px, `touch-action: manipulation`, `overscroll-behavior: none`, `lang` attributes with per-language font stacks, and `<ruby>` for furigana.
8. **Claude handoff sheet.** Copy the prompt inside the tap, then navigate to `claude://claude.ai/new?q=` / `x-safari-https://claude.ai/new?q=` / `https://claude.ai/new?q=`. Remember which works, with a share-sheet alternative. Keep prompts to about 1,800 characters or fewer.
9. **Sound effects** through one `AudioContext`, resumed on gesture or visibility. Leave `audioSession` on `auto`. Chime first, then voice.
10. **Reminders:** keep the Google Calendar 07:30 event. Optionally add a badge for the due count after a notification opt-in. No push server.
11. **Build a hidden 진단(Diagnostics) screen** that logs the iOS UA, display-mode, the `getVoices()` list and timing, `persisted()`/`estimate()`, `MediaRecorder.isTypeSupported` results, `webkitSpeechRecognition` presence and a self-test result, plus the SW version. Run it once on the user's iPhone to settle the open questions below.
12. Optional: `navigator.wakeLock.request('screen')` during listening or shadowing drills (fixed for Home Screen apps in 18.4).

## Open risks to test on the real iPhone
1. **Exact iOS version and settings.** Check whether the phone is on 27.3 or older, and confirm Lockdown Mode is off (it disables both speech APIs) and Siri/Dictation is on (needed for speech recognition).
2. **Voice list.** What `getVoices()` returns in standalone mode for ja-JP, en-US and en-GB, how long it takes to fill, and whether `voiceschanged` fires.
3. **Voice quality.** Whether "lang-only" (no `voice`) sounds better than any listed voice, and whether it ever picks an Enhanced voice selected in Spoken Content.
4. **TTS with the ring/silent switch** on and off, in standalone mode. Also whether `audioSession.type='playback'` changes it.
5. **TTS reliability.** The first utterance after a cold start (clipped?), and TTS after background → foreground (stuck queue? does the watchdog recover?). Perceived speed at rates 0.75, 1.0 and 1.25 in each language.
6. **Speech recognition in standalone.** Whether the first session works, and whether the second and third do (the iOS 27 regression), with and without the TTS-cue / no-`abort()` workaround. Check `ja-JP` and `en-US`, and whether it works offline (on-device).
7. **Keyboard dictation** in a text field in standalone mode (ja and en), including how its output normalizes against stored kanji/kana.
8. **Mic prompt frequency.** Every launch? Between takes more than 1 minute apart within one launch, with tracks stopped after each take? After app switching? Does setting Safari's microphone permission to 허용 for all websites stop the prompts in the Home Screen app?
9. **Recording and playback.** The `MediaRecorder` MIME type; whether the recorded blob plays back; output route after `track.stop()` (speaker vs earpiece) with and without AirPods; volume of the model clip right after recording.
10. **TTS while the mic is open** (on purpose, as a test). Confirm the mute behaviour on the installed iOS build and that re-acquiring the stream recovers it.
11. **Storage.** `persist()` result and `estimate()` quota in standalone mode. Whether data survives an iOS update and reboot. Whether deleting and re-adding the icon really wipes data (test with a dummy app name).
12. **Backup round trip.** Share sheet → "파일에 저장" of `.json` → import via file picker. Also the clipboard fallback on the first tap after launch (iOS < 27.2 bug).
13. **Service worker update.** Deploy a new build; on resume from background, does the banner appear? Does a cold start pick up the new version? Does a fully offline cold start work in airplane mode?
14. **Cached audio offline.** Units play after download; uncached units fall back to TTS. Blob-URL playback works after app relaunch (Safari 26.2 fix).
15. **Layout on iOS 27.** Status-bar area, bottom strip, landscape (bugs 313800 and 336512), keyboard behaviour with `interactive-widget`, and the icon in Dark/Tinted/Clear Home Screen modes.
16. **Kanji glyph forms** with and without `lang="ja"` (直 骨 角 写 化 今) on a Korean-language device.
17. **Claude handoff.** Which of `claude://claude.ai/new?q=`, `x-safari-https://claude.ai/new?q=` and `https://claude.ai/new?q=` opens the Claude app or Safari; whether the prompt is prefilled; whether the clipboard write finishes before iOS switches apps; login state in the in-app Safari sheet; whether the Claude app appears in the share sheet for plain text.
18. **Web Audio chimes.** With the silent switch on (expected muted), after lock/unlock (`interrupted` → `resume()`), and alongside the user's music (should mix, not stop it).
19. **Badge.** Whether it appears only after notification permission and persists after the app closes.
20. **Install flow on iOS 26/27.** Share → 홈 화면에 추가 with "웹 앱으로 열기" on; the name and icon match the manifest and apple-touch-icon.
