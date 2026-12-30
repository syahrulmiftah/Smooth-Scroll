# Website Scroll Video

Turns any public web page into a smooth scrolling MP4, on your own computer.
Nothing is uploaded: the page is opened in a private headless Chrome, recorded
frame by frame, and saved as a file.

**Windows only** for now (built and tested on Windows 11).

## Download

**[Download for Windows](https://github.com/syahrulmiftah/Smooth-Scroll/releases/latest/download/Website-Scroll-Video-Windows.zip)** (40 MB)

1. Right-click the ZIP and choose **Extract All**.
2. Open the new folder and double-click **Start**.
3. The first time, wait while it downloads Chrome and ffmpeg (about 160 MB).

The app then opens in your browser. Keep the small window open while you use it,
and close it to stop. To remove the app, delete its folder.

Windows may say “Windows protected your PC”, because the app isn’t signed. Choose
**More info**, then **Run anyway**.

## Use

1. Paste a link and press **Load**. The sections, page map and timeline show up
   first; a live preview follows a few seconds later.
2. Choose the motion, speed and format.
3. Under **Pauses**, pick **Each section** to stop where each section begins.
   Drag a marker on the page map to move a stop. That turns the suggestions into
   your own stops, which you can add, remove and fine-tune.
4. Press **Download video**.

**Curve strength** bends the motion curve: 0% is a constant speed, 100% is the
standard curve, 200% starts and stops much softer with a faster middle.

## Good to know

- Sites behind a login or a bot check can't be recorded.
- Cookie banners are recorded like any other part of the page.
- The floating "Made in Framer" badge on Framer sites is left out.
- Pages that fake scrolling by moving one big layer (some Locomotive and
  custom WebGL sites) can't be scrolled by this app.
- Videos are made frame by frame, so a slow computer takes longer but never
  makes a choppy video.
- Settings are remembered in your browser. Temporary files live in `.tmp/` and
  are cleared an hour after use and at every start.

## How it is built

| Folder | What it does |
| --- | --- |
| `shared/timeline.ts` | All timing: curves, pauses, clip length. Used by both the preview and the recorder, so they always agree. |
| `server/inpage/page.js` | Runs inside the page: finds the sections and where to stop for each. |
| `server/inpage/clock.js` | Runs inside the page: replaces its clock, so time moves one frame at a time. |
| `server/chrome.ts` | Opens pages and draws single frames. |
| `server/record.ts` | Measures pages, records the preview and the video. |
| `src/` | The interface (React, Tailwind, shadcn). |

```powershell
npm test
```

The tests include reading the scroll position and animation time back out of
every frame of finished videos. The interface tests use the built version, so
run `npm run build` after changing anything in `src/`.

## Run from the code

You need [Node.js](https://nodejs.org) 22.12 or newer. Download this project, open
a terminal in its folder, and run:

```powershell
npm install
```

```powershell
npm start
```

Then open http://127.0.0.1:4317. Press Ctrl+C in the terminal to stop. After the
first time, `npm start` is all you need.

The install downloads ffmpeg, and the first start downloads headless Chrome
(about 290 MB unpacked). Both stay inside the project folder.

To build the ZIP yourself, run `npm run package`. It ends up in `release/`.

## Safety

The app only accepts connections from your own computer. Don’t put it on a public
server as it is: it opens any link it is given, and has no accounts or limits.

## Licence

[MIT](LICENSE). ffmpeg and Chrome are downloaded separately and have their own
licences.
