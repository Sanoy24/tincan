# Contributing

Thanks for helping out.

**Reporting a bug.** Include your browser and version, both languages, and what the console says. If captions are
wrong, say what was spoken and what appeared.

**Fixing a phrase.** The front page greets people with "Can you hear me?" in every supported language. If yours sounds
off, correct `hello` in `src/languages.ts`.

**Sending a change.**

1. Open an issue first for anything larger than a fix, so nobody wastes work.
2. Keep each pull request to one change.
3. Run `npm run build`, `npm test` and `npm run test:e2e`.

**Adding a language.** It has to be supported by both TinyASR and Chrome's Translator API. Add it to
`src/languages.ts` with its model pack.
