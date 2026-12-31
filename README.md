# Garden Letter

A greeting website: a 3D fly-through of a flower field in the wind, petals that rise and form a
portrait, a headline, and a letter behind a secret code. Everything visible is editable from an admin panel.

## Run it

1. Install Node.js 18 or newer (https://nodejs.org).
2. Double-click `start.bat` (or run `node server.js`).
3. Open http://localhost:3000/admin and choose your admin password (first time only).

- Site: http://localhost:3000/
- Admin: http://localhost:3000/admin

No `npm install` is needed. The 3D engine and fonts are bundled in `public/`.

## What the admin can change

- **Pictures** – up to 8 (JPG/PNG/WebP). The first is the main portrait in the moon; all of them pass through the rose at the end. With none, the petals form a beating heart.
- **Music** – an MP3 that starts when she taps the opening button.
- **Opening screen** – its words and button.
- **Theme** – six themes (sky, mountains, flowers, letter colours).
- **Writing** – tab title, headline, sub-line, button labels, the secret-code box, the code itself, and the letter.
- **After the letter** – the question that asks for a name, the phrase the word-rose is written with (and whether to add 50+ languages), and the last line.
- **Last scene** – upload a close-up of her eyes, set the boy's name and the sentences; a boy on a hill at night looks up at her eyes written out of those sentences.
- **Sleep or Paris** – after the last scene she types her own name and chooses. Sleep shows your goodnight message. Paris opens a live 3D Paris (Eiffel Tower, avenue, café) that the two of you share in real time.
- **Names entered** – every name typed into the question is saved (`data/answers.json`) and listed here; the page tells the visitor the answer is shared.
- **Admin password.**

Changes are saved in the `data/` folder (`settings.json`, `photos/`, `music.mp3`, `answers.json` and the password hash). Back that folder up; delete it to reset everything.

## Paris, together

1. She chooses Paris. Her avatar arrives under the Eiffel Tower with her name above it. The music stops here.
2. Keep the admin panel open: a banner appears at the top ("… chose Paris"). Press **Enter Paris**. Your avatar appears next to hers with your name.
3. Both of you walk with the on-screen circle (or arrow keys / W A S D), drag to look around, pinch or scroll to zoom, and take pictures.
4. You can **Ask to hold hands** (she accepts or declines; you can ask again), **Sit at the café** to eat together, and **Propose** (your avatar kneels; she answers; a yes ends in a hug, hearts and fireworks).

The two phones talk through this server, so both must be able to reach it: it has to be online (see below), not only on your own computer.
One visitor at a time is supported.

## Putting it online

Any Node host works (Render, Railway, a VPS) or Docker:

    docker build -t garden-letter .
    docker run -p 3000:3000 -v garden-data:/data -e ADMIN_PASSWORD=choose-a-long-one garden-letter

- Set the `ADMIN_PASSWORD` environment variable on a public host, so nobody else can claim the admin page before you open it.
- The `data/` folder must be on a persistent disk. On Render's free plan the disk is wiped on every deploy/restart, so edits and the photo would be lost there without a paid disk.
- Serve it over HTTPS.

## Files

- `server.js` – the web server, admin login and storage (no dependencies).
- `public/index.html`, `garden.js` – the page, timeline, portrait and letter.
- `public/field3d.js` – the 3D field: flower models, grass, wind, sky, lighting.
- `public/rose3d.js` – the 3D rose model. `public/wordflower.js` – that rose written out of “I love you” ~50,000 times, zoomable.
- `public/gaze.js` – the last scene (the boy and the eyes written in sentences).
- `public/paris.html`, `public/paris.js` – the shared Paris scene and avatars.
- `public/themes.js` – theme colours and flower palettes (add your own here).
- `public/admin.html` – the admin panel.
- `public/vendor/` – three.js (MIT licence). `public/fonts/` – Great Vibes and Cormorant Garamond (SIL Open Font Licence).
