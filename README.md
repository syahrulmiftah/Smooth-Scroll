# Website Scroll Video

Turns any public web page into a smooth scrolling MP4, on your own computer.
Nothing is uploaded: the page is opened in a private headless Chrome, recorded
frame by frame, and saved as a file.

**Windows only** for now (built and tested on Windows 11).

## Download

**[Download for Windows](https://github.com/syahrulmiftah/Smooth-Scroll/releases/latest/download/Website-Scroll-Video-Setup.exe)** (113 MB)

1. Open the downloaded file. It installs by itself and needs no administrator
   password.
2. The first time, the app downloads Chrome and ffmpeg (about 160 MB) and shows
   how far it is. After that, only the websites you record need the internet.

Windows may say “Windows protected your PC”, because the app isn’t signed. Choose
**More info**, then **Run anyway**.

Start it from the desktop or the Start menu. To remove it, go to Windows
**Settings → Apps → Installed apps**. Your videos are kept.

## Use

1. Paste a link and press **Load**. The sections, page map and timeline show up
   first; a live preview follows a few seconds later.
2. Choose the motion and speed.
3. Under **Pauses**, pick **Each section** to stop where each section begins.
   Drag a marker on the page map to move a stop. That turns the suggestions into
   your own stops, which you can add, remove and fine-tune.
4. Under **Screen**, choose whether the site is laid out for a phone, a tablet, a
   computer, or a width of your own.
5. Under **Format**, choose the size of the video, or **Custom size** for your own
   width and height.
6. Press **Make video**. It is saved in **Videos\Website Scroll Videos**. If you’re
   in another window, Windows tells you when it’s ready.

**Curve strength** bends the motion curve: 0% is a constant speed, 100% is the
standard curve, 200% starts and stops much softer with a faster middle.

### Many websites at once

Open **Many websites**, paste a list of links and choose the screens: phone, tablet,
computer, or any widths you type. Every link is recorded once for each screen, one
after the other. A link that fails doesn’t stop the rest, and you can try the failed
ones again. Up to 200 videos per list.

### Let an AI do it

The app can be used by AI apps that support MCP, such as Claude. Press **Use with an
AI** and copy the text for your AI app. Then ask for what you want, for example:

> Record example.com and example.com/pricing for phone and computer, pausing on each
> section.

The app itself contains no AI. Your AI app only sends it links and settings, the
recording happens on your computer, and the app’s window doesn’t have to be open.

## Good to know

- Sites behind a login or a bot check can't be recorded.
- Cookie banners and chat bubbles are hidden. An unusual one can slip through. If
  something you wanted is missing, turn off **Hide cookie banners and chat**.
- The floating "Made in Framer" badge on Framer sites is left out.
- Pages that fake scrolling by moving one big layer (some Locomotive and
  custom WebGL sites) can't be scrolled by this app.
- Videos are made frame by frame, so a slow computer takes longer but never
  makes a choppy video.
- Settings are remembered. Temporary files are cleared an hour after use and at
  every start.

## How it is built

| Folder | What it does |
| --- | --- |
| `shared/timeline.ts` | All timing: curves, pauses, clip length. Used by both the preview and the recorder, so they always agree. |
| `server/inpage/page.js` | Runs inside the page: finds the sections and where to stop for each. |
| `server/inpage/clock.js` | Runs inside the page: replaces its clock, so time moves one frame at a time. |
| `server/chrome.ts` | Opens pages and draws single frames. |
| `server/record.ts` | Measures pages, records the preview and the video. |
| `server/tools.ts` | Downloads Chrome and ffmpeg the first time. |
| `server/bulk.ts` | Makes many videos, one after the other. |
| `server/mcp.ts` | Lets an AI app make videos (MCP). |
| `desktop/` | The desktop app’s window, saving and notifications (Electron). |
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

This way the interface runs in your browser. `npm run desktop` opens it as the
desktop app, and `npm run installer` makes the installer in `release/`.

## Safety

The app only accepts connections from your own computer. Don’t put it on a public
server as it is: it opens any link it is given, and has no accounts or limits.

## Licence

[MIT](LICENSE). The installed app lists the licences of what it
contains in `resources/LICENSES.txt`. ffmpeg and Chrome are downloaded separately and have their own
licences.
