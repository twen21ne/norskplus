# Norsk+

A personal Norwegian (Bokmål) learning web app. Installable on iPhone (Safari → Share → Add to Home Screen). Runs fully in the browser, hosted free on GitHub Pages; progress is stored on the device. Works with the laptop off.

- **Course**: the Teach Yourself Norwegian book, 16 units split into parts (dialogues, word lists, true/false, phrases, grammar, exercises with answer checking, culture, "Forstår du?" role-play). Progress saves automatically. Stored encrypted (copyrighted); unlock once per device with the code.
- **Read**: ~124 graded stories and dialogues A0–B2, foldable levels, unread first, per-sentence EN button, play all, slow mode, AI "new story for me".
- **Voice**: every built-in sentence and word is pre-recorded with a natural neural Norwegian female voice (`audio/`, book audio encrypted in `audio/b/`). AI-made text uses Gemini's natural voice (cached); device voice only as last fallback.
- **Talk**: role-plays (everyday + one per course unit + your own), voice input via Gemini transcription (works in the iPhone home-screen app), hands-free mode, 💡 answer ideas, corrections.
- **Scan**: objects (boxes, quiz, learn all) and text mode (signs, menus, letters → lines with translations). Recent scans kept.
- **Learn**: spaced repetition words, sentence trainer (dictation, build, meaning) from what you read, grammar, native phrases.
- AI order: Gemini (free key in Settings) → Groq (optional) → free no-key backup (Pollinations, ~1 reply / 45 s).

## Dev
- `python -m http.server 8765` and open http://localhost:8765
- Vocab: `data/vocab/<topic>.json` → `node scripts/build-vocab.js` → `data/vocab.json`; `node scripts/validate-vocab.js`
- Content + audio (private inputs are gitignored: `book-src/` incl. `.code` and `.salt`, `stories-src/`, `audio-src/`):
  1. `node scripts/build-content.mjs jobs` – lists texts without audio
  2. `python scripts/tts.py 20` – records them (edge-tts, nb-NO-PernilleNeural; needs `pip install edge-tts miniaudio lameenc`)
  3. `node scripts/build-content.mjs pack` – writes `data/stories-extra.json`, encrypted `data/book.bin`, encrypted book audio, `data/audio.json`
- Bump `V` in `sw.js` on each deploy (the app reloads itself once when a new version is installed).
