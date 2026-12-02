# Speakroom

A Thai-language mobile web app for A2 English speaking practice. Open [Speakroom](https://varittorn-bain.github.io/speakroom-english/) in Safari or Chrome. The 16 role-plays cover eight weeks of everyday conversations and QA work.

Choose a lesson, listen, tap the microphone, and confirm the recognized text before sending it. If recognition is unavailable, record and listen to your answer, assess it yourself, or type a reply. Fresh assessment prompts have no hints. The suggested daily routine is 20 minutes.

## Run locally

Use Node 22 or later for the tests. The static app has no package dependencies.

```sh
node --test
python3 -m http.server 4173 --bind 127.0.0.1 --directory public
```

Open http://localhost:4173. For a separate phone use the HTTPS Pages link.

## Speech and data

GitHub Pages serves the files in `public/`. The conversation engine runs in the browser and follows the lesson's goals. Native speech recognition may use the browser vendor's speech service. The app asks before invoking it. Recording-only mode keeps audio on the device. Saved clips live in IndexedDB and can be deleted in the progress view. Session history, confirmed replies, and review phrases stay in browser storage. Clearing site data also clears progress.

The separate optional Worker in `worker/` supports online prompt rephrasing and transcription when deployed alongside the static files on a suitable private host with a server-side `OPENAI_API_KEY`. The published GitHub Pages app uses the local lesson engine. No API credentials are needed for normal practice.
