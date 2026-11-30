# Wrong Turn

Paste a browser game link and invite someone to play. Wrong Turn flags repeated scenes and long pauses. The designer can jump to the footage, read what the player expected, and compare the next build.

[Open the playtest desk](https://wrong-turn-playtest.netlify.app/capture/) · [Try the scripted replay](https://wrong-turn-playtest.netlify.app/capture/#case-1) · [Compare two builds](https://wrong-turn-playtest.netlify.app/capture/?view=builds&example=rooftops)

![A game-link invitation beside the playable rooftop replay](docs/playtest-desk.jpg)

## Try it

In the rooftop replay, select **Show F1**. At **1.08 seconds** the RELAY sign points right. Gemini cites that frame for the authored account about following the arrow. Select **Review this moment**, then **Neither fits**. Your decision sits beside the original account.

For your own game, paste its URL, label the build, and copy the invitation. The player shares the game tab in desktop Chrome, reviews the flags, and sends you a saved `.wtr` file. Open it to review their run. Import a second build to compare.

## How inference works

Firebase AI Logic reads three frames before seeing the player’s words. It returns a cited hypothesis and a change to test, or leaves the cause unresolved. Private frames stay on-device on supported Chrome installations. The bundled public replay allows cloud fallback. Cloud design suggestions use player-approved text.

## Run locally

Use Node.js 24.12 or later.

```sh
npm ci
npm run dev
```

Capture and replay work without credentials. For Gemini, configure Firebase AI Logic and App Check, then copy `.env.example` to `.env.local` and fill in your web app settings. [Firebase setup](https://firebase.google.com/docs/ai-logic/hybrid/web/get-started)

`npm test` runs unit tests. `npm run build` creates the production site.
