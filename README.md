# Norsk+

A personal Norwegian (Bokmål) learning web app. Installable on iPhone (Safari → Share → Add to Home Screen). Runs fully in the browser, hosted free on GitHub Pages; progress is stored on the device.

- Daily lesson with spaced repetition (reviews + new words), 8 exercise types
- ~1,400 words in 28 topics, 22 grammar lessons, 130 native expressions, 20 stories, 14 dialogues
- Tap any Norwegian word to translate it
- AI (free Google Gemini key, set in the app): conversation partner, writing coach, camera scan, custom stories
- Streak, weekly chart, consistency heatmap, level estimate, trophies

## Dev
- `python -m http.server 8765` and open http://localhost:8765
- Vocab source: `data/vocab/<topic>.json` → `node scripts/build-vocab.js` → `data/vocab.json`
- `node scripts/validate-vocab.js` checks the vocab files
- Bump `V` in `sw.js` on each deploy so phones pick up the new version
