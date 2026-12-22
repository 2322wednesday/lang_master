# Claude handoff without an API key: design and verification for Lang Master

> Status: research note, verified on **2026-12-22**. Claude iOS app at the time of writing: **1.261218.19** (released 2026-12-20, requires iOS 18.0 or later).
> Evidence tags used below:
> **[Official]** Anthropic or Apple documentation ·
> **[Measured]** fetched or measured by me on 2026-12-22 ·
> **[Observed]** third-party device tests or bug reports ·
> **[Secondary]** third-party compendium or guide ·
> **[Inference]** my own reasoning, not verified.

## Summary

1. `https://claude.ai/new?q=<encoded>` fills in the composer and **never sends on its own**. The web version stopped auto-sending in October 2025, and Desktop's `claude://` auto-send was removed in version 1.1.2321. claude.ai shows a caution notice on prompts that arrive through a link. For chat links, only Claude Desktop documents `q` (truncated at about 14,000 characters); web and iOS behavior is observed, not documented.
2. claude.ai's live apple-app-site-association file claims `/new` for the Claude iOS app, so a *tapped* `https://claude.ai/new?q=…` link is a universal link. An iPhone test in November 2026 saw the app open with the text filled in and not sent. `claude://claude.ai/new?q=…` also opened the app with the text in place, but the mobile docs only document `claude://code/…`.
3. From an installed Home Screen PWA, a tapped universal link probably opens the Claude app, but the evidence is indirect, and an October 2026 report saw Safari open instead. When the app doesn't open, iOS shows an in-app Safari view that isn't signed in to claude.ai. So **the app must always copy the prompt to the clipboard first**.
4. Length: each Hangul or kana character becomes 9 URL characters. With realistic content, the templates produce URLs of 2.9K to 4.7K characters. Default to an 8,000-character URL cap, with per-field caps and a copy-only fallback, and raise the cap only after a long-prompt test on the device.
5. Share sheet: Claude shows up as a share target (the "Ask Claude" intent), but what it does with shared text is undocumented, so it is a fallback only.
6. Voice mode is on every plan and supports English, Japanese and Korean (non-English is in beta). It doesn't detect the language on its own. Flow: send the text setup prompt, then tap the sound-wave icon, with the voice language set to English or Japanese.
7. Design: copy first, then a real `<a href>` to `https://claude.ai/new?q=`. If Claude doesn't open, a fallback sheet offers `claude://`, the share sheet, Safari and copy again. A one-time **"Claude 연결 테스트"** on the iPhone picks the route and the URL cap.

## Findings

### 1. `claude.ai/new?q=`: fill-in, auto-send, caution notice, other parameters

**Finding:**
- [Official] For Claude Desktop, `claude://claude.ai/new?q=…` opens a new chat, and "the prompt field is prefilled with that text so you can review and send it". Text passed in `q` "is truncated to roughly 14,000 characters", and every value must be URL-encoded (help article updated 2026-06-30). Claude Code links follow the same rule: the composer is filled in and nothing is sent. `https://claude.ai/code/new?q=…` fills the mobile Code composer. `claude-cli://open?q=…` limits `q` to 5,000 characters and shows the warning "Prompt from an external link".
- [Observed] The plain web URL used to send automatically. On 2025-10-03 a user reported that `claude.ai/new?q=…` now "just sits there, waiting for a prompt" (anthropics/claude-code#8827, closed as off-topic for that repo). Since then it only fills in the prompt:
  - In a signed-in browser on 2026-09-24 the link "arrives prefilled with the full lesson prompt", and "claude.ai shows a caution banner on URL-prefilled prompts, which we can't suppress". That course's lesson text now tells students: "Claude shows a caution notice on any prompt that arrives through a link; that's expected" (ben-domingue/irw-course#16 and commit 46cb78b).
  - The AIL device tests (2026-11-11) describe the web link as "Device-tested: fills the composer, never sends" and "Never sent by itself in device tests, signed in or out." Signed out, desktop Chrome kept the message through sign-in, but **Android Chrome lost it at the login page**.
  - In the same tests, desktop Chrome showed this warning above a link-filled prompt, as typed by the tester: "Use caution before running this prompt. Malicious content could trick Claude into attempting harmful actions or sharing your data."
- [Observed] The security history explains the design:
  - **Claudy Day** (Oasis Security, published 2026-03-18, updated 2026-05-27): HTML tags hidden inside `q` were "invisible in the text box but fully processed by Claude when the user hit Enter". Oasis says Anthropic fixed it.
  - **PromptFiction** advisory (disclosed 2026-07-15, crediting the finding to Oasis Security): a Desktop `claude://claude.ai/new?q=` link "opened a new conversation and immediately submitted the `q` parameter as a prompt" until Desktop 1.1.2321, which "now requires the user to manually review and send prompts delivered via a `claude://` link". The advisory says the web app "requires the user to actually press Enter before it's sent."
- [Observed, unofficial] A reverse-engineered "unofficial README" of `/new` (2026-02-20) lists:
  - `project=<uuid>`
  - `model`, only when a feature flag is on
  - `thinking=extended`
  - `attachment`
  - `skill-name`, which replaces a literal `{skill-name}` inside `q`
  - `error`, `mode`, `incognito`, `spotlight` and `modal`

  It also says `q` "is run through a prefill safety check before being set": prompts that don't match a pre-approved prefill are flagged and may trigger an "untrusted prompt modal". Signed-out users are sent to login first. None of this is documented, and the page says "All processing is client-side."

**Confidence:** **High** that `q` fills in the prompt and never sends (official for Desktop, plus several independent observations for the web). **Medium** on the exact form of the caution notice. **Low** for the extra parameters.

**Sources:**
- https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link
- https://code.claude.com/docs/en/mobile
- https://code.claude.com/docs/en/deep-links
- https://github.com/anthropics/claude-code/issues/8827
- https://github.com/ben-domingue/irw-course/issues/16
- https://ail-spec.github.io/ail/ (raw data: https://ail-spec.github.io/ail/status.json and https://raw.githubusercontent.com/ail-spec/ail/main/compatibility/results.csv)
- https://github.com/DuarteSantos8/openNutrition/issues/142
- https://www.oasis.security/blog/claude-ai-prompt-injection-data-exfiltration-vulnerability
- https://www.pranavaraparla.com/vibe-coding-security/advisories/2026-07-promptfiction-claude-desktop.html
- https://austegard.com/blog/claudeainew-unofficial-readme.html

**Recommendation for Lang Master:**
- Treat `q` strictly as "fill in the prompt; the user presses send". Every button label and toast should say so.
- Show a one-time explainer about the caution notice (wording in Recommendation 4).
- Use only `q` in v1. Don't add `project`, `model` or `thinking`.
- In user-typed or content values, replace `<` and `>` with `＜` and `＞`. [Inference] This avoids any HTML-tag cleaning claude.ai added after Claudy Day.

### 2. iPhone: universal links, the Claude app honoring `?q=`, and the `claude://` scheme

**Finding:**
- [Measured] I fetched `https://claude.ai/.well-known/apple-app-site-association` (the copy on Apple's CDN is identical). For the app ID `Q6L2SF6YDW.com.anthropic.claude` it lists components in this order:
  - first, `{"#":"no_universal_links","exclude":true}`
  - …
  - `{"/":"/new","#":"settings*"}`
  - `{"/":"/new","#":"?*","exclude":true}`
  - `{"/":"/new"}`
  - …
  - `{"?":"?*","exclude":true}`
  - then `/chat/<uuid>`, `/project/<uuid>`, `/settings/usage`, `/artifacts` and others.

  `/code/*`, `/share/*`, `/artifact/*` and `/cowork…` are also claimed.
- [Official, Apple] In a component, a missing `?` or `#` key defaults to `*` (matches everything), and the first matching component wins. Therefore:
  - `https://claude.ai/new?q=…` **with no `#fragment`** is a universal link for the Claude app.
  - Adding any fragment except `#settings…` keeps the link in the browser.
- [Inference] Sending `/new` *with* a query string to the app, while excluding every other URL that has a query, suggests the app is built to read `/new?…`.
- [Observed] The file changes over time, and reports disagree:
  - On 2026-10-20 a PR (WolfTronixSD/hobby-hub#3) reported that on phones its Claude button "opened claude.ai in Safari, which could ask you to log in again", stated that "claude.ai/new isn't one of claude.ai's universal-link paths", and switched to `claude://` first, with a "page still visible?" check and a website fallback after 1.5 seconds.
  - An audit of the live file on 2026-10-21 (sprintengine/wf#116) and my fetch on 2026-12-22 both show `/new` claimed.
  - On 2026-11-08, `/directory/*` was not claimed (anthropics/claude-ai-mcp#1238). It is claimed in today's file.
- [Official] The mobile help article (updated 2026-05-06) says: "The Claude mobile apps for iOS and Android respond to the `claude://` URL scheme". However:
  - It documents only Code routes: `claude://code`, `claude://code/{session-id}`, and `claude://code/new?q=&repo=&branch=&mode=` (with `prompt` accepted as an alias of `q`).
  - The matching universal links are `https://claude.ai/code/…`.
  - "These links require Claude Code access on your account."
  - **Regular chats (`/new`) are not documented for mobile.**
- [Observed] AIL tested an iPhone 13 with the latest apps on 2026-11-11 (raw results.csv rows):
  - `https://claude.ai/new?q=…` tapped in a private browser tab, app installed and signed in: "the OS offered to open the signed-in app" (the note says Safari asked "Open in Claude?"; the device box lists Chrome). The app opened with the prompt filled in and not sent.
  - Accents and line breaks: "it respect accents, euro lines, etc, same message".
  - The https link scanned straight from the Camera app (no landing page): the app opened, but "the message does not appear". **The same camera test with `claude://claude.ai/new?q=…` kept the message.**
  - AIL's summary of the scheme: "Opened the app with the message on iOS and Android. Fails if the app is not installed, so it should never be a default."
- [Observed] The Drafts action "Open in Claude" uses `claude://claude.ai/new?q=[[draft]]` and says it "Works on both the Claude Desktop app and the Claude Mobile app".
- [Observed] On an iPhone, `claude://claude.ai/<path the app doesn't handle>` opens the app and lands "on a new chat / home screen" (anthropics/claude-ai-mcp#1238, 2026-11-08). So the scheme is registered on iOS, and routes it doesn't know just open the app.
- [Official, Apple] Apple's guide to debugging universal links (technical note TN3155) says:
  - Entering the URL in the address bar "will never open the app".
  - A link on the same domain as the previous page stays in the browser.
  - The choice made by long-pressing a link "will set the default behavior for your device when following universal links from this domain in the future".
- [Reported] Universal links need a real user tap. In Apple Developer Forums thread 779457, Apple's developer-support engineer recommends universal links over custom schemes. Other forum threads (772550 and 772563, read only through search snippets) report that navigations started by script or after a delay open the web page instead of the app.
- Home Screen web app (installed PWA):
  - [Reported] Apple forum thread 779457 (April 2025): from a Home Screen web clip on iPad, `window.open` to the native app's link "works well when the user manually taps button" and "does nothing" without a tap. A custom URL scheme showed "Do you want to open <app name>?".
  - [Reported] WebKit bug 247270 (iOS 16): Home Screen web apps open external links in an in-app web view. Navigating to universal links produced an "Untitled" back link at the top-left. [Inference] That means the native app did open.
  - [Secondary] Apple's WWDC23 session, as quoted on progressivewebapps.com: links outside the web app's scope "open in Safari View Controller".
  - [Observed] That in-app view "shares no cookies with Safari" (iOS 17.6.1, devswha/ovis#4528). If the universal link doesn't fire, the user sees claude.ai's login page instead of their chat.

**Confidence:**
- **High** that `/new` is a universal-link path today (measured). **Medium** that it stays that way: the file changes, and one October report disagrees.
- **Medium** that the iOS app reads `q` from a tapped `/new` link: one third-party device test, nothing documented, and a camera launch that lost the text.
- **Medium-low** for the exact path "installed PWA → universal link → Claude app": I found no direct test, only the iPad web-clip thread and the WebKit bug.
- `claude://claude.ai/new?q=` on iOS: **medium** (AIL device test plus the Drafts action; not documented for mobile chats).

**Sources:**
- https://claude.ai/.well-known/apple-app-site-association
- https://developer.apple.com/documentation/bundleresources/applinks/details-swift.dictionary/components-swift.dictionary
- https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links
- https://support.claude.com/en/articles/14898120-open-the-claude-mobile-app-with-a-link
- https://ail-spec.github.io/ail/
- https://raw.githubusercontent.com/ail-spec/ail/main/compatibility/results.csv
- https://directory.getdrafts.com/a/25n
- https://github.com/anthropics/claude-ai-mcp/issues/1238
- https://github.com/sprintengine/wf/issues/116
- https://github.com/WolfTronixSD/hobby-hub/pull/3
- https://developer.apple.com/forums/thread/779457
- https://developer.apple.com/forums/thread/772550 and https://developer.apple.com/forums/thread/772563 (search snippets only)
- https://bugs.webkit.org/show_bug.cgi?id=247270
- https://progressivewebapps.com/platforms/ios-safari/
- https://github.com/devswha/ovis/issues/4528
- https://apps.apple.com/us/app/claude-by-anthropic/id6473753684

**Recommendation for Lang Master:**
- The primary route is a real anchor the user taps: `<a href="https://claude.ai/new?q=…">`, with no fragment, no `target` and no redirect in between.
- The secondary route is `claude://claude.ai/new?q=…`. Expect a confirmation dialog ("Open in Claude?") on each tap, and an error if the app is missing.
- Let the calibration pick the default. If the https link loses the text when Claude starts cold but the scheme keeps it (the pattern in AIL's camera test), make the scheme the default.
- Never use either route without copying the prompt to the clipboard first.
- Don't use `claude.ai/code/new` for language chats. It starts a Claude Code session that runs in the cloud against a GitHub repository (see Finding 7).
- Add the "Claude 연결 테스트" calibration (Recommendation 2) and the Notes long-press repair tip (Recommendation 4).

### 3. Practical maximum length of `q`

**Finding:**
- [Official] Desktop truncates `q` at about **14,000 characters** of text. Claude Code terminal links (`claude-cli://`) cap it at 5,000. **No limit is documented for the web app or the iOS app.**
- [Observed] AIL's data sets `safeUrlLength: 2000`. A comment on openNutrition#142 (2026-12-21) by AIL's maintainer says "we only verified up to about 2,000 characters after `encodeURIComponent`" and advises to "measure the encoded length, not the raw text".
- [Measured] I sent curl requests to `https://claude.ai/new?q=…` with URLs from 124 to 65,024 characters (Korean and ASCII mixes). Every request reached Cloudflare's bot check (HTTP 403 with `cf-mitigated: challenge`), and none got `414 URI Too Long`. Requests of 70,024 characters or more were dropped at the HTTP/2 level. So the network path accepts about 64 KB, and a real browser passes the bot check. **This says nothing about where the web or iOS client truncates.**
- [Measured] `encodeURIComponent` turns each Hangul syllable, kana or kanji into **9 characters** (3 UTF-8 bytes, each written as `%XX`). ASCII letters stay 1 character, and a space becomes `%20` (3 characters). A 1,500-character Korean prompt is therefore about 13,500 encoded characters.
- [Measured] The six templates in this document, filled with realistic content, produce URLs of **2,867 to 4,719 characters**. The worst case, with every field at the caps in Recommendation 3 and filled with Korean, is **6,770 to 12,053** characters (at most 1,927 characters of text). With the shrink rules in Recommendation 3, every worst case fits under 8,000 (largest 7,864). Template-only lengths are 416 to 1,010 characters (see Prompt templates).
- [Inference] The mobile and web clients may truncate at the same ~14,000 characters as Desktop. That is untested.

**Confidence:** **High** for the Desktop limit and the encoding math. **Medium** for the network ceiling. **Low** for where the web and iOS clients truncate (nothing verified above ~2,000 encoded characters).

**Sources:**
- https://support.claude.com/en/articles/14729294-open-claude-desktop-with-a-link
- https://code.claude.com/docs/en/deep-links
- https://ail-spec.github.io/ail/status.json
- https://github.com/DuarteSantos8/openNutrition/issues/142
- my own probe on 2026-12-22 (method described above)

**Recommendation for Lang Master:**
- Set a default cap of `MAX_URL_LEN = 8000` characters on the whole URL.
- Normalize text to NFC, give each field a cap (counted in code points), and shrink optional fields first.
- If the URL still doesn't fit, open `https://claude.ai/new` without `q` and rely on the copied prompt.
- If the on-device long-prompt test passes (a 1,500-character Korean prompt with an end marker), raise the cap to 12,000.
- Implementation is in Recommendation 3.

### 4. Share-sheet route (`navigator.share({ text })`)

**Finding:**
- [Secondary] The Web Share API works in Safari and in Home Screen web apps since iOS 12.2. It must be called from a user gesture.
- [Official] On iOS 18 and later, the Claude help center describes an "Ask Claude" App Intent that can be reached from "the Share menu" ("Select text and use the Share menu to send it directly to Claude"). The intent can answer "without opening the Claude app". Messages sent this way count toward usage limits.
- [Observed] Sharing a PDF from Mail to Claude: "the app always starts a **new** conversation" (anthropics/claude-code#94021, opened 2026-09-13, closed by a bot as inactive). A comment on 2026-12-01 says a chat picker appeared for a few weeks and a later update removed it (unverified).
- [Secondary] A guide updated in September 2026 says "anything sharable from any app (webpages, photos, PDFs, selected text) has a "Share to Claude" target". It doesn't say whether shared text is sent at once.
- **Unknown:** whether shared plain text lands in the composer unsent, is sent at once, or is answered in a system sheet without opening a chat you can continue.

**Confidence:** **Medium** that Claude appears in the share sheet. **Low** on what then happens to the text.

**Sources:**
- https://support.claude.com/en/articles/10263469-use-claude-app-intents-shortcuts-and-widgets-on-ios
- https://github.com/anthropics/claude-code/issues/94021
- https://learn.techwithdarin.com/guides/claude-app/
- https://progressivewebapps.com/platforms/ios-safari/

**Recommendation for Lang Master:**
- Keep this as a fallback button in the failure sheet ("공유 시트로 보내기"), and share only `{ text }` (no `title` or `url`, which some targets join into the text).
- Check what happens on the device (test T5). If Claude sends right away, rename the button "바로 질문하기(공유)" and don't use it for role-play.

### 5. Claude iOS voice mode for spoken role-play (English and Japanese)

**Finding:**
- [Official] Voice mode help article (fetched 2026-12-22). Availability and setup:
  - **Who and where:** all plans, including Free, on iOS, Android, Desktop and web; "built to work best from your phone".
  - **Starting it on mobile:** "Tap the voice mode icon (sound wave symbol next to the microphone icon) in the text input field", choose a voice, then speak.
  - **Two modes:** hands-free, which is the default and replies at natural pauses, and **push-to-talk** for noisy places.
  - **Voice and speed:** tap the gear inside voice mode (on iPhone it is at the bottom-left in some chats).
  - **Languages:** English, **Japanese** and **Korean** are among about 50 supported languages, and "Languages other than English are in beta".
  - **Setting the language:** **Settings > Voice and dictation > Language (under Voice mode)**.
  - **Default language:** "Until you choose a language, voice mode may start in your device's language", which is Korean here. "You can also ask Claude to switch languages during a voice conversation."
- [Official] The same article on using a voice conversation:
  - You can switch between text and voice in the same conversation, and "previous context carries over".
  - Voice counts toward the plan's usage limits.
  - Transcripts are saved and audio is deleted by default.
  - If voice mode misbehaves, the article says to update the app ("requires iOS 18 or later").
  - You can switch models from the model selector inside voice mode. "Claude Fable is not currently available in voice mode."
- [Official] The July 23, 2026 blog post says:
  - Voice mode runs on Opus, Sonnet and Haiku, using "the fastest version" of the selected model. The Free plan gets Haiku only.
  - "Claude doesn't automatically detect your language." You must set the language for voice mode specifically, because earlier language settings don't carry over.
- [Official] The December 17, 2026 changelog says "Voice mode and dictation now work in more languages, in beta on all plans."
- [Official] **Dictation** is separate. It turns speech into text in the input box, and Claude replies in text. It supports Japanese, Korean and English, and non-English languages are in beta. You pick the language the first time you use it. To change it later, go to Settings > "Voice and dictation" > "Language" under **Dictation**. It is a separate setting from the voice-mode language, and only one dictation language is active at a time. The Claude Home Screen widget has a button for "Instantly opening the app in dictation mode" (help article 10263469).
- [Official] **Live translation** (beta; Pro, Max and Ultra plans; iPhone and Android) "helps you talk in person with someone who speaks another language". The saved conversation can't be continued. [Inference] It helps on a trip to Japan, but it is not a practice tool.
- [Official] The iPhone and Android apps "can now answer with quiz, translation, and link cards" (changelog 2026-11-24: generally available on Free, Pro, Max and Team plans in the latest app version, rolling out). [Inference] A "확인 문제" may appear as an interactive card. Whether it does is Claude's choice and can't be forced.
- [Inference] There is no documented link that starts voice mode or carries a prompt into it. The workable flow: the link fills in the role-play setup → the user sends it in text → Claude's first line arrives → the user taps the sound wave.
- [Inference] If the voice language is Japanese and Claude explains in Korean, speech recognition and the spoken reply will both struggle. Keep voice sessions in the target language only, and ask for the Korean feedback **in text after leaving voice mode**.

**Confidence:** **High** for availability and how to operate it (official). **Medium** for how well Japanese voice suits an absolute beginner (non-English is beta, and recognition of beginner speech is untested).

**Sources:**
- https://support.claude.com/en/articles/11101966-use-voice-mode
- https://claude.com/blog/think-through-hard-problems-in-voice-mode
- https://claude.com/changelog/more-voice-and-dictation-languages
- https://support.claude.com/en/articles/10065434-use-dictation-on-claude-mobile
- https://support.claude.com/en/articles/10263469-use-claude-app-intents-shortcuts-and-widgets-on-ios
- https://support.claude.com/en/articles/19080023-use-live-translation
- https://claude.com/changelog/cards-come-to-iphone-and-android
- https://learn.techwithdarin.com/guides/claude-app/ (secondary: "Fable models aren't available in voice mode")

**Recommendation for Lang Master:**
- Give the role-play screen a **텍스트 / 음성** choice. Voice uses the voice variants of the templates in this document.
- Show a short pre-flight card before handing off (Recommendation 6).
- For Japanese, default to text with Japanese dictation for the user's turns until the late N5 units. Then offer voice with push-to-talk and a slower speed.
- English role-play can go straight to voice.

### 6. Home Screen web-app constraints that shape the design

**Finding:**
- [Secondary] `navigator.clipboard.writeText` works since iOS 13.4, "only inside a user gesture handler".
- [Secondary] Website data of Home Screen web apps is kept separate from Safari. Cookies are copied once, when the app is added (iOS 17.2 and later).
- [Observed] On iOS 17.6.1, links to other sites opened "in a view inside the app" that "shares no cookies with Safari" (devswha/ovis#4528). That app opened them with `target="_blank"` and `window.open`. An audit of another site keeps phone links in the same tab, noting "(good: needed for universal links)" (sprintengine/wf#116).
- [Observed] The undocumented `x-safari-https://` scheme forces a URL to open in Safari. It was reported working on iOS 15, 17 and 18, but not on iOS 16.
- [Inference] Opening a URL in Safari through `x-safari-https://` is like typing it into Safari, so it never opens the Claude app (per Apple's TN3155). It is only useful when the user is signed in to claude.ai in Safari.

**Confidence:** **Medium**. The sources are secondary, but they agree with each other.

**Sources:**
- https://progressivewebapps.com/platforms/ios-safari/
- https://github.com/devswha/ovis/issues/4528
- https://github.com/sprintengine/wf/issues/116
- https://christiantietze.de/posts/2023/05/safari-for-mac-url-scheme
- https://developer.apple.com/documentation/technotes/tn3155-debugging-universal-links

**Recommendation for Lang Master:**
- Start the clipboard write **synchronously in the tap handler** before the browser follows the link.
- Never call `preventDefault()` and then navigate later, and don't wait for anything before navigating.
- Offer `x-safari-https://` only as a labelled last resort.

### 7. Alternatives considered

**Finding:**
- [Official] **Claude API:** "A paid Claude subscription enhances your chat experience, and the Claude API is billed separately." That contradicts the project's no-API-key decision, so it is out of scope.
- [Official] **Claude Code mobile link:** `https://claude.ai/code/new?repo=owner/name&q=…` (a universal link; `mode`, `branch` and `model` are optional, and `model` needs iOS app 1.261109 or later) opens the Code composer in the app with the repository selected, "ready to review and send". Values must be URL-encoded "with spaces written as `%20` rather than `+`". It needs Claude Code access, and cloud sessions work on a GitHub repository. Use it only for *adding content to the repository*, not for chats.
- [Official] **iOS Shortcuts:** the "Ask Claude" intent works from Shortcuts, Siri, Spotlight and the Share menu. [Inference] It is one-shot and the user has to build the shortcut, so it is not suitable for role-play.
- [Measured, Inference] **Existing chats and projects:** `/chat/<uuid>` and `/project/<uuid>` are universal links, but only without a query string. The app could open a pinned "Lang Master 튜터" project whose instructions hold the learner profile, but it can't fill in a prompt there. `project=` on `/new` is unofficial.

**Confidence:** **High** for the first three (official). **Medium** for the fourth.

**Sources:**
- https://support.claude.com/en/articles/9876003-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan
- https://code.claude.com/docs/en/mobile
- https://support.claude.com/en/articles/10263469-use-claude-app-intents-shortcuts-and-widgets-on-ios
- https://claude.ai/.well-known/apple-app-site-association

**Recommendation for Lang Master:**
- v1: chat handoff through `/new?q=` only.
- Optional v2: a "Claude Code로 바로 추가" button for practice items (Recommendation 7).

## Recommendations

1. **Build `src/ai/handoff.ts`: copy first, then a real anchor (P0).**
   - Build each URL when the button is rendered.
   - The user taps a plain `<a href>`. Don't set `target`, don't call `preventDefault`, don't use `window.location`, and don't wait for anything before navigating.
   - In the same click handler, start the clipboard write, show a toast, and start the "did Claude open?" watcher.

   ```ts
   // src/ai/handoff.ts
   export type Route = 'universal' | 'scheme';
   export const MAX_URL_LEN_DEFAULT = 8000; // raise to 12000 only after on-device test T4 passes

   export function claudeNewChatUrl(prompt: string, route: Route = 'universal'): string {
     const q = encodeURIComponent(prompt.normalize('NFC')); // space -> %20 (never '+'), newline -> %0A
     return (route === 'scheme' ? 'claude://claude.ai/new' : 'https://claude.ai/new') + '?q=' + q;
   }

   // For user-typed or content fields only (not for the fixed variant strings).
   export function cleanField(value: string, maxCodePoints: number): string {
     const s = value.normalize('NFC').replace(/</g, '＜').replace(/>/g, '＞').trim();
     const cps = Array.from(s); // code points, so surrogate pairs and emoji are never split
     return cps.length <= maxCodePoints ? s : cps.slice(0, maxCodePoints - 1).join('') + '…';
   }

   export interface Fitted { full: string; urlPrompt: string | null; shortened: boolean }

   /** full = what goes on the clipboard; urlPrompt = what goes into ?q= (null -> open /new without q). */
   export function fitPrompt(
     render: (v: Record<string, string>) => string,
     fields: Record<string, string>,          // content fields, already cleaned and capped
     shrinkOrder: string[],                    // optional fields, least important first
     maxUrlLen = MAX_URL_LEN_DEFAULT,
   ): Fitted {
     const full = render(fields);
     let cur = fields;
     let text = full;
     for (const k of shrinkOrder) {
       if (claudeNewChatUrl(text).length <= maxUrlLen) break;
       cur = { ...cur, [k]: cleanField(cur[k] ?? '', 40) };
       text = render(cur);
     }
     const fits = claudeNewChatUrl(text).length <= maxUrlLen;
     return { full, urlPrompt: fits ? text : null, shortened: fits && text !== full };
   }

   /** Must be called synchronously inside the tap handler (iOS allows clipboard writes only during a user gesture). */
   export function copyNow(text: string): Promise<boolean> {
     if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text).then(() => true, () => false);
     const ta = document.createElement('textarea');
     ta.value = text; ta.readOnly = true; ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
     document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length);
     let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
     ta.remove();
     return Promise.resolve(ok);
   }

   /**
    * onStillHere: Lang Master is still visible after `ms`, so Claude did not come to the front.
    * onCameBack: the page was hidden and is visible again within `returnMs`. This covers an in-app
    * Safari view that hid the page but showed a claude.ai login screen instead of the app.
    */
   export function watchHandoff(onStillHere: () => void, onCameBack: () => void, ms = 2500, returnMs = 60000): void {
     const t0 = Date.now();
     let left = false;
     const onVis = () => {
       if (document.visibilityState === 'hidden') { left = true; return; }
       if (left && Date.now() - t0 < returnMs) { stop(); onCameBack(); }
     };
     const onHide = () => { left = true; };
     const stop = () => {
       document.removeEventListener('visibilitychange', onVis);
       window.removeEventListener('pagehide', onHide);
     };
     document.addEventListener('visibilitychange', onVis);
     window.addEventListener('pagehide', onHide);
     window.setTimeout(() => { if (!left) { stop(); onStillHere(); } }, ms);
     window.setTimeout(stop, returnMs);
   }
   ```

   ```tsx
   // AskClaudeLink.tsx; useSettings, toast, openFallbackSheet and showReturnSnackbar are app helpers
   export function AskClaudeLink({ fitted, label }: { fitted: Fitted; label: string }) {
     const route = useSettings((s) => s.claudeRoute); // 'universal' until calibration says otherwise
     const href = fitted.urlPrompt ? claudeNewChatUrl(fitted.urlPrompt, route) : 'https://claude.ai/new';
     return (
       <a href={href} onClick={() => {
         void copyNow(fitted.full).then((ok) => toast(
           !ok ? '복사에 실패했어요 · 아래 메뉴에서 다시 복사해 주세요'
           : fitted.urlPrompt === null ? '프롬프트를 복사했어요 — Claude 입력창을 길게 눌러 붙여넣기'
           : fitted.shortened ? '길어서 일부만 채웠어요 — 전체 내용은 복사돼 있어요'
           : '프롬프트를 복사했어요 — Claude에서 확인 후 보내기를 눌러 주세요'));
         watchHandoff(() => openFallbackSheet(fitted), () => showReturnSnackbar(fitted));
       }}>{label}</a>
     );
   }
   ```

   - **Offline** (`navigator.onLine === false`): render a `<button>` instead. It copies the prompt, saves the question to a local "질문함" (question box), and shows the toast "오프라인이에요 · 질문함에 저장하고 복사해 뒀어요".

2. **Add a one-time "Claude 연결 테스트" under Settings (P0).** Undocumented behavior can change with any app update, so measure it on the user's own iPhone. Show it the first time a Claude button is used, and offer to rerun it after 60 days.
   - **Step 1, universal link:** open `https://claude.ai/new?q=` with a short test prompt. The exact URL is:
     `https://claude.ai/new?q=%5BLang%20Master%20%EC%97%B0%EA%B2%B0%20%ED%85%8C%EC%8A%A4%ED%8A%B8%5D%20%EC%9D%B4%20%EB%AC%B8%EC%9E%A5%EC%9D%B4%20%EC%9E%85%EB%A0%A5%EC%B0%BD%EC%97%90%20%EB%B3%B4%EC%9D%B4%EB%A9%B4%20%EC%84%B1%EA%B3%B5%EC%9D%B4%EC%97%90%EC%9A%94.%20%EB%B3%B4%EB%82%B4%EC%A7%80%20%EB%A7%88%EC%84%B8%EC%9A%94.%0A%ED%95%9C%EA%B5%AD%EC%96%B4%C2%B7%E6%97%A5%E6%9C%AC%E8%AA%9E(%E3%81%AB%E3%81%BB%E3%82%93%E3%81%94)%C2%B7English%20%C2%B7%20%EB%81%9D`

     It decodes to "[Lang Master 연결 테스트] 이 문장이 입력창에 보이면 성공이에요. 보내지 마세요." and a second line, "한국어·日本語(にほんご)·English · 끝".

     When the user returns to Lang Master (`visibilitychange` to visible), ask: 「Claude 앱 입력창에 테스트 문장이 그대로 들어 있었나요?」 with the answers [예] [앱은 열렸지만 비어 있었어요] [웹/로그인 화면이 열렸어요].

     Run step 1 twice: once with Claude open in the background, and once after force-quitting Claude (「Claude 앱을 위로 밀어 완전히 종료한 뒤 다시 눌러 주세요」). In AIL's tests one launch path lost the text.
   - **Step 2, custom scheme:** the same prompt through `claude://claude.ai/new?q=…`, also after a force-quit.
   - **Step 3, long prompt:** about 1,500 Korean characters (about 13.5K encoded) ending with the marker "끝-1500", sent through the route that passed. Ask whether the marker is visible.
   - **Step 4, optional:** the share sheet.
   - **What gets saved:**
     - `claudeRoute`: `universal` if both runs of step 1 passed, else `scheme` if step 2 passed, else `copy`.
     - `maxUrlLen`: 12,000 if step 3 passed, otherwise 8,000. If even the template-sized prompts arrive cut off, use 4,000.
     - `testedAt` and the iOS version from the user agent.
   - When `claudeRoute` is `copy`, the buttons copy the prompt and open `https://claude.ai/new`.

3. **Length budget (P0).**
   - Cap each content field in code points:
     - `ja_text` 120, `meaning_ko` 80
     - `my_question` 200, `example_sentence` 200
     - `question` 300, `my_answer` 200, `correct_answer` 200, `extra_context` 200
     - `scenario` 200, `partner_role` 60, `my_role` 60, `goal` 150, `target_expressions` 200
     - `vocab_list` 400, `grammar` 150, `existing_examples` 200
     - `unit_title` 40, `expression` 80, `can_do_ko` 120, `difficulty` 60; `scenario_ko` and `goal_ko` as `scenario` and `goal`
   - Shrink order per template (each field is clipped to 40 code points in turn until the URL fits):
     - (a) and (b): none needed. At the caps their worst case is 6,770 and 7,300.
     - (c) `extra_context` → `question`
     - (d) `target_expressions` → `goal_ko` → `scenario_ko`; (e) `target_expressions` → `goal` → `scenario`
     - (f) `existing_examples` → `vocab_list` → `grammar`

     Measured with all-Korean worst cases, every template then fits under 8,000 (largest 7,864, template (e)). Under a 4,000 cap the worst cases fall back to copy-only.
   - Normalize to NFC. Decomposed Hangul (NFD) would make the encoded size two to three times larger.
   - Never exceed 14,000 characters of decoded prompt text.
   - Add unit tests:
     - Every template has no placeholders left after rendering.
     - At maximum field length, every template fits after shrinking, or falls back to copy-only.
     - A Korean, Japanese, emoji and newline string survives an encode and decode round trip.

4. **Failure sheet and Korean UI copy (P0).** Open the sheet when `watchHandoff` reports that the page never hid, and keep it dismissible. With the `claude://` route, iOS's own "Open in Claude?" dialog can make the sheet appear early.
   - Return snackbar (`onCameBack`, the user is back within 60 seconds): 「Claude에 질문이 안 들어갔나요?」 with the button [다른 방법으로 열기], which opens the sheet. Show it for 8 seconds without blocking anything. This covers the case where an in-app Safari view showed a claude.ai login page and the user closed it.
   - Title: 「Claude가 열리지 않았나요?」 Body: 「질문 내용은 이미 복사해 두었어요.」
   - Buttons:
     1. 「Claude 앱으로 열기」 → `claude://claude.ai/new?q=…`, or `claude://claude.ai/new` when the prompt is copy-only
     2. 「공유 시트로 보내기」 → `navigator.share({ text: fitted.full })`
     3. 「Safari에서 열기」 → `'x-safari-' + claudeNewChatUrl(urlPrompt)` (hide it if it failed in calibration)
     4. 「다시 복사하기」
   - Footer, for when a login page appeared: 「로그인 화면이 열렸다면 닫고 Claude 앱을 직접 연 뒤, 입력창을 길게 눌러 '붙여넣기' 하세요.」
   - Help text, for when links keep opening on the web: 「메모 앱에 https://claude.ai/new 를 붙여넣고 길게 눌러 'Claude에서 열기'를 고르세요. 다음부터는 앱으로 열려요.」
   - One-time explainer on first use: 「Claude 화면에 '링크로 채워진 프롬프트' 주의 문구가 보일 수 있어요. Lang Master가 만든 질문이니 내용을 확인하고 보내기를 누르면 돼요. 보내기 전에는 아무것도 전송되지 않아요.」

5. **Store templates as data, with variants for the learner's stage (P0).**
   - Keep the six templates in `src/ai/templates.ts`, plus the variants `pron_rule`, `line_format`, `example_rule`, `lang_rule` and the learner-profile strings.
   - The renderer replaces only `{identifier}` (regex `/\{([a-z_]+)\}/g`), so the JSON braces in template (f) are left alone.
   - The Korean pronunciation variant follows the unit's `show_ko_pron` flag from the curriculum (`docs/curriculum/*.json`, checked by `scripts/validate-curriculum.mjs`). This matches the "처음만 표시" decision.

6. **Role-play flow (P1).**
   - Scenario sources: Japanese units already have `dialogue_scenarios`, and English units have `dialogue_scenarios` plus `roleplay_prompt_idea`.
   - Add structured fields so the templates can be filled without free text: `roleplay: { scenario, partner_role, my_role, goal, target_expressions, difficulty }`. Japanese units use `scenario_ko` and `goal_ko`.
   - Pre-flight card shown before the handoff. The Claude menu names are in English in the docs, so confirm the Korean labels on the device:
     1. 「Claude가 열리면 내용을 확인하고 보내기」
     2. 「(음성) 첫 대사가 오면 입력창 옆 음파 아이콘을 탭」
     3. 「음성 언어를 English/日本語로: 설정 › Voice and dictation › Voice mode Language — 처음엔 기기 언어(한국어)로 시작할 수 있어요. 말로 'Let's speak English' / '日本語で話しましょう'라고 해도 돼요」
     4. 「시끄러우면 눌러서 말하기(push-to-talk), 음성 모드 톱니바퀴에서 속도 조절」
     5. 「끝낼 때: 영어 'END' / 일본어 '끝' — 음성 모드는 종료 후 '피드백'·'END'를 입력」
     6. (Japanese text role-play) 「일본어로 말해서 입력하려면 입력창의 마이크(받아쓰기)를 쓰세요. 받아쓰기 언어는 설정 › Voice and dictation › Dictation의 Language에서 일본어로 바꾸고, 끝나면 원래대로 돌려 두세요」

7. **Round trip for practice items (P1).**
   - Define `langmaster.practice.v1` in `docs/content/practice-schema.md`, and add `scripts/validate-practice.mjs` to check:
     - item types and ids are unique
     - the `answer` index is in range
     - for Japanese, `reading` is kana only
     - `register` is one of casual, neutral or formal
   - After template (f), the screen shows three steps: 「① Claude 답변의 json 블록 복사 → ② Claude Code에 붙여넣고 아래 문장 함께 보내기 → ③ 배포 후 앱 새로고침」. The text to send to Claude Code is in the Prompt templates section.
   - Optional v1.1: 「붙여넣어 바로 추가」. The PWA checks the pasted JSON against the schema and stores the items on the device in IndexedDB, with no redeploy.
   - Optional v2: a 「Claude Code로 바로 추가」 link, `https://claude.ai/code/new?repo={owner}/{repo}&q=…`, that asks Claude Code to generate, validate and open a PR. This route is official, but needs Claude Code access and a GitHub connection.

8. **Batching and economy (P2).**
   - Add 「오늘의 오답 한꺼번에 해설」: template (c) with up to 5 mistakes, using the same shrink rules.
   - Answers are capped at 15–20 lines to fit a phone screen and save usage.
   - The "질문함" from Recommendation 1 can be sent in one batch later.

9. **Maintenance (P2).** Record a "last verified" date for:
   - the AASA file (`/new` still claimed)
   - the Desktop and mobile link articles
   - the voice-mode language list

   Rerun the calibration after major Claude app updates, or whenever the failure sheet appears twice in a row.

## Open risks to test on the real iPhone

| # | What to test | How | Pass | If it fails |
|---|---|---|---|---|
| T1 | Installed PWA, tapped universal link | Lang Master opened from the Home Screen; Claude installed and signed in; tap the calibration step 1 link | Claude app comes to the front, text is in the composer with Korean, Japanese and the line break intact, and nothing is sent | Switch to `claude://`. Note whether an in-app Safari view appeared and whether it was signed out (what the October 2026 hobby-hub PR reported for its site) |
| T2 | Cold start | Force-quit Claude, then repeat T1 | Text still filled in (AIL's camera launch of the https link lost the message; the same test with `claude://` kept it) | Make `claude://` the default; the clipboard covers the rest |
| T3 | Custom scheme from the PWA | Calibration step 2 | iOS asks "Open in Claude?" once, then the app opens with the text | Fall back to copying and opening `https://claude.ai/new` |
| T4 | Long prompt | Calibration step 3 (about 13.5K encoded) | The end marker "끝-1500" is visible | Keep the 8K cap; if template-sized prompts are cut off, use 4K |
| T5 | Share sheet | `navigator.share({ text })` from the PWA | Claude is listed, opens a new chat, text not sent | Hide the button, or relabel it if Claude sends at once |
| T6 | Caution notice in the app | Read what the iOS app shows for a prompt that came from a link | Wording recorded for the in-app explainer | Update the copy |
| T7 | Remembered "open in browser" choice | If links start opening on the web, use the Notes long-press fix (Recommendation 4) | Links open the app again | Keep the help text in the failure sheet |
| T8 | `x-safari-https://` | Failure sheet → 「Safari에서 열기」 on the user's iOS version | Safari opens claude.ai with the text, if signed in there | Hide the button |
| T9 | Clipboard from the PWA | After each route, long-press the Claude composer and choose Paste | The full prompt is pasted, including the end of long prompts | Use the textarea fallback; if both fail, show the prompt in a selectable text box |
| T10 | Failure-sheet timing | 2.5 s timer with both routes | No sheet when the app opened. On the scheme route the sheet may appear behind iOS's confirm dialog | Lengthen the timer, or open the sheet only when the user returns |
| T11 | Return snackbar | Close an in-app Safari view; also come back from a real Claude chat after 30 s | Snackbar after the Safari view; after a real chat it is easy to ignore | Shorten the 60 s window or drop the snackbar |
| T12 | Voice mode in Japanese and English | Set the voice language, try push-to-talk and a slower speed, say beginner phrases | Recognizes the beginner's Japanese and speaks slowly | Text role-play with Japanese dictation |
| T13 | Dictation (Japanese) | Set the dictation language to Japanese, then use the microphone icon during text role-play | Correct kana and kanji | Type with the Japanese keyboard |
| T14 | Claude Code access requirement | The mobile article says its `claude://` links "require Claude Code access" (stated for Code routes) | Chat route works on the user's plan | Use the universal link or copy-only |
| T15 | Drift after app updates | Rerun the calibration after major Claude app or iOS updates | Same route still passes | Switch route; the AASA file changed at least once between 2026-11-08 and 2026-12-22 (`/directory` was added) |
| T16 | Quiz cards | Does the 「확인 문제」 render as an interactive quiz card? | Nice to have | No action |

## Prompt templates

Shared conventions:
- Placeholders are `{snake_case}`, and only that pattern is replaced. Empty optional fields such as `{extra_context}` leave a blank line, which is harmless.
- All values pass through `cleanField`: NFC, `<>` → `＜＞`, and the field caps.
- None of the templates contains `<`, `>` or triple backticks.

The lengths below were measured with `encodeURIComponent` on realistic sample content on 2026-12-22. Every template is well under the ~1,500-character budget before URL encoding.

| Template | Template only | Filled (sample) | URL with `https://claude.ai/new?q=` |
|---|---|---|---|
| (a) Japanese question | 470 | 519 | 3,349 |
| (b) English expression | 566 | 614 | 3,293 |
| (c) Mistake explanation | 416 | 456 (ja) / 628 (en) | 2,867 / 2,884 |
| (d) Japanese role-play | 542 (voice version 536) | 624 | 4,041 |
| (e) English role-play | 633 (voice version 709) | 803 | 4,515 |
| (f) Practice-item JSON | 1,010 | 1,153 | 4,719 |

Variant values (inserted by the app):

```text
learner_profile (ja): 한국어 모국어 화자, 일본어 완전 초보(히라가나 학습 중, 목표: 여행·일상 회화와 JLPT N5). 한자에는 히라가나 읽기를 달아 줘.
learner_profile (en): 한국어 모국어 화자인 연구자, 영어 중상급(CEFR B2 정도), 목표는 C1(원어민 구어·학술·비즈니스)
lang_name: 일본어 | 영어
pron_rule (show_ko_pron=true):  그 옆에 한글 발음도 적어 줘. 예) すみません(스미마셍)
pron_rule (show_ko_pron=false): 한글 발음은 적지 마(내가 따로 요청할 때만).
line_format (show_ko_pron=true):  ①일본어(한자 뒤 괄호에 읽기, 예: 水(みず)) ②한글 발음 ③한국어 뜻
line_format (show_ko_pron=false): ①일본어(한자 뒤 괄호에 읽기, 예: 水(みず)) ②한국어 뜻
example_rule (ja): 읽기와 한국어 뜻 포함, N5 수준
example_rule (en): 한국어 뜻 포함, 실제로 자연스러운 문장
lang_rule (ja): 일본어 문장에는 reading(전체 히라가나 읽기) 필드를 넣고, 한자는 N5 범위만 써 줘.
lang_rule (en): 원어민이 실제로 쓰는 자연스러운 문장으로 쓰고, 항목마다 register(casual/neutral/formal) 필드를 넣어 줘.
my_question (default when empty): 특별한 질문은 없어. 핵심 위주로 알려 줘.
difficulty: 쉬움: 친절하고 천천히 | 보통: 정중하지만 날카로운 질문 1~2개 | 어려움: 회의적인 상대처럼 강하게 반론
count (default): 10 (ja) | 8 (en)
```

### (a) Asking about a Japanese word or sentence (absolute beginner)

```text
[Lang Master · 일본어 질문]
나는 한국어가 모국어인 일본어 완전 초보야. 히라가나를 배우는 중이고, 목표는 여행·일상 회화와 JLPT N5야. 지금 단원: {unit_title}
아래 일본어를 초보 눈높이에 맞춰 한국어로 설명해 줘.

일본어: 「{ja_text}」
앱의 뜻풀이: {meaning_ko}
내 질문: {my_question}

답변 형식(전체 15줄 이내):
1. 읽기: 한자마다 괄호로 히라가나 읽기를 달아 줘. 예) 水(みず) {pron_rule}
2. 뜻: 자연스러운 한국어 번역, 그리고 단어·조사별 뜻
3. 쓰임: 언제, 누구에게 쓰는지와 공손함 정도(반말/정중체)
4. 예문 2개: N5 수준 단어로, 읽기와 한국어 뜻 포함
5. 한국어 화자가 헷갈리기 쉬운 점 1가지
6. 확인 문제 1개(정답은 내가 답한 뒤에 알려 줘)
문법 용어는 쉬운 말로 풀어 주고, 이어지는 질문에도 같은 수준으로 답해 줘.
```

### (b) Asking about an English expression (B2 → C1)

```text
[Lang Master · 영어 표현 질문]
나는 한국어가 모국어인 연구자야. 영어는 중상급(CEFR B2 정도)이고, 원어민 구어 표현과 학술(논문·리뷰·학회 Q&A)·비즈니스(메일·회의·협상) 영어를 C1 수준으로 올리는 게 목표야.

표현: "{expression}"
앱 예문: "{example_sentence}"
내 질문: {my_question}

설명은 한국어로, 예시는 영어로(전체 20줄 이내):
1. 핵심 뉘앙스: 한국어 직역과 다른 점
2. 격식: casual / neutral / formal 중 어디인지, 쓰면 어색한 상황
3. 자주 함께 쓰는 단어(연어)와 문형
4. 대안 3개: 더 캐주얼 / 비슷한 / 더 격식, 각각 차이 한 줄
5. 예문 3개: 일상 대화, 연구(논문·학회), 업무(메일·회의) 각 1개
6. 한국인이 자주 하는 실수 1~2개 (✗ → ✓)
7. 요즘 원어민이 실제로 쓰는지: 낡았거나 어색하면 솔직히 말해 줘
마지막에 이 표현을 직접 써 보게 하는 짧은 질문 1개를 내 주고, 내 답을 교정해 줘.
```

### (c) Explaining my mistake (my answer vs the correct answer)

```text
[Lang Master · 오답 해설]
학습자: {learner_profile}
언어·단원: {lang_name} · {unit_title}
문제 유형: {exercise_type}
문제: {question}
내 답: {my_answer}
정답: {correct_answer}
{extra_context}

내가 왜 틀렸는지 한국어로 짧고 정확하게 설명해 줘.
1. 판정: 틀린 이유 한 줄. 내 답도 문맥상 맞거나 거의 맞다면 그렇다고 말해 줘(앱 채점이 좁을 수 있어).
2. 규칙: 관련 문법·어휘 규칙을 쉬운 말로 2~3줄
3. 비교: 내 답과 정답이 뜻·뉘앙스에서 어떻게 다른지
4. 정답 패턴 예문 2개({example_rule})
5. 다음에 안 틀리는 요령 한 줄
6. 같은 유형 확인 문제 1개(정답은 내가 답한 뒤에 알려 줘)
```

### (d) Japanese role-play for a beginner (one turn at a time)

Text version:

```text
[Lang Master · 일본어 회화 연습]
나는 한국어가 모국어인 일본어 완전 초보야(히라가나 학습 중, 목표: 여행·일상 회화와 JLPT N5). 지금까지 배운 단원: {unit_title}. 아래 상황으로 롤플레이를 해 줘.

상황: {scenario_ko}
너: {partner_role} / 나: {my_role}
목표: {goal_ko}
써 보고 싶은 표현: {target_expressions}

규칙:
- 한 번에 한 턴만 말하고 내 대답을 기다려 줘. 네 대사는 1~2문장, N5 수준 단어와 정중체(です・ます)만 써 줘.
- 네 대사는 이렇게 표시해 줘: {line_format}
- 그 아래에 내가 할 수 있는 대답 힌트 2개(일본어·읽기·뜻)를 줘.
- 내 일본어에 실수가 있으면 다음 대사 전에 한국어로 짧고 부드럽게 고쳐 줘(✗→✓, 이유 한 줄). 내가 한국어로 쓰면 일본어로는 어떻게 말하는지 알려 줘.
- 내가 '끝'이라고 하면 멈추고 한국어로 정리해 줘: 잘한 점, 고칠 점 3개, 오늘의 표현 5개(읽기·뜻).
첫 대사로 시작해 줘.
```

Voice version: keep everything above `규칙:` and replace the rules block with:

```text
규칙(음성 모드로 연습할 거야):
- 일본어로만, 천천히, 한 번에 짧은 1문장만 말하고 내 대답을 기다려 줘. N5 수준 단어와 정중체(です・ます)만.
- 내가 못 알아들은 것 같으면 더 쉬운 말로 한 번 더 말해 줘. 내가 한국어로 말하면 그 말을 일본어로 어떻게 하는지 천천히 말해 줘.
- 대화 중에는 교정하지 마. 내가 음성 모드를 끝내고 '피드백'이라고 입력하면 한국어 텍스트로 정리해 줘: 잘한 점, 고칠 점 3개, 오늘의 표현 5개(한자 읽기·뜻 포함).
지금은 텍스트로 첫 대사만 보여 줘. 내가 음성 모드를 켜면 이어서 말해 줘.
```

### (e) English role-play for academic and business scenarios, with a feedback summary

Example scenarios to put in `{scenario}`:
- 「국제 학회(ML 시스템 세션) 발표 직후 Q&A — 주제: 트랜스포머 추론용 저전력 가속기」
- 「공동연구자와 원고 마감을 2주 미루는 협상(화상 회의)」
- 「리뷰어 코멘트에 대한 rebuttal 방향을 지도교수와 상의」
- 「해외 파트너사와 PoC 범위·일정 조율 회의」

```text
[Lang Master · 영어 롤플레이]
나는 한국어가 모국어인 연구자야. 영어는 중상급(B2 정도)이고, 학술·비즈니스 상황에서 C1 수준으로 말하는 게 목표야. 아래 상황으로 영어 롤플레이를 해 줘.

상황: {scenario}
너: {partner_role} / 나: {my_role}
내 목표: {goal}
연습할 표현: {target_expressions}

규칙:
- 끝까지 역할을 유지하고 영어로만 말해 줘. 한 턴에 2~4문장만 말하고 내 대답을 기다려.
- 실제 {partner_role}처럼 후속 질문과 반론을 해 줘. 난이도: {difficulty}
- 진행 중에는 교정하지 말고 기록만 해 둬. 내 말이 이해되지 않을 때만 되물어 줘.
- 내가 "hint"라고 쓰면 자연스러운 대답 2개(neutral/formal)를 보여 줘.
- 내가 "END"라고 쓰면 멈추고 한국어로 피드백해 줘:
  1) 잘한 점 2개
  2) 고칠 문장 3~5개: 내 문장 → 더 자연스러운 문장(이유 한 줄)
  3) 이 상황에서 쓰기 좋은 표현 5개(뜻 포함)
  4) 5점 만점 점수(유창성·정확성·격식·대응 전략)와 다음 연습 과제 1개
첫 대사로 시작해 줘.
```

Voice version: add this line as the last rule, before 「첫 대사로 시작해 줘.」:

```text
- 음성 모드로 할 거야: 한 턴은 2~3문장으로 짧게. END 피드백은 내가 음성 모드를 끝내고 'END'라고 입력하면 텍스트로 줘.
```

### (f) "Make more practice items for unit X" (JSON to paste into Claude Code)

```text
[Lang Master · 연습문제 만들기]
학습자: {learner_profile}
단원: {unit_id} {unit_title} (언어: {lang})
단원 목표: {can_do_ko}
어휘·표현: {vocab_list}
문법·포인트: {grammar}

이 단원용 새 연습문제 {count}개를 만들어 줘.
- 유형은 mcq(4지선다), cloze(빈칸), order(어순 배열), translate(한국어→{lang_name})를 골고루.
- 위 어휘와 이전 단원 수준만 쓰고, 다음 예문과 겹치지 않게: {existing_examples}
- 정답은 하나만 되게, 오답 선택지는 그럴듯하게. 다른 정답도 맞으면 accept에 넣어 줘.
- mcq의 answer는 choices의 번호(0부터), order의 tokens는 섞은 순서로.
- {lang_rule}
- explain_ko는 한국어 1~2문장.

출력은 아래 형식의 json 코드 블록 하나만(앞뒤 설명 없이). id는 {unit_id}-ai01부터:
{"schema":"langmaster.practice.v1","lang":"{lang}","unit_id":"{unit_id}","source":"claude-chat","items":[
{"id":"","type":"mcq","prompt_ko":"","question":"","choices":["","","",""],"answer":0,"explain_ko":""},
{"id":"","type":"cloze","prompt_ko":"","sentence":"빈칸은 ___","answer":"","accept":[],"explain_ko":""},
{"id":"","type":"order","prompt_ko":"","tokens":[],"answer":"","explain_ko":""},
{"id":"","type":"translate","prompt_ko":"","source_ko":"","answer":"","accept":[],"explain_ko":""}]}
```

Fill-in notes:
- `{vocab_list}` uses the curriculum's pipe format as is, for example `水|みず|물, …` for Japanese and `word | 품사 | 뜻` for English.
- `{unit_id}` follows the existing ids (`ja-u03`, `en-a04`).

Text the user sends to Claude Code together with the pasted JSON (the app shows it as a copy button):

```text
아래 JSON(langmaster.practice.v1)을 {unit_id} 연습문제로 추가해 줘. scripts/validate-practice.mjs로 검증하고, 정답이 여러 개 가능하거나 단원 범위(어휘·한자·문법)를 벗어난 문항은 고치거나 빼 줘. 바뀐 점을 요약하고 커밋해 줘.
```
