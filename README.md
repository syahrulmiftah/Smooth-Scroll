# Website Scroll Video

Turns any public web page into a smooth scrolling MP4, on your own computer.
Nothing is uploaded: the page is opened in a private headless Chrome, recorded
frame by frame, and saved as a file. In English and Indonesian.

[Bahasa Indonesia](#bahasa-indonesia)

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

The app has three screens. You set videos up on the first two, and make them on the
third.

### One website

1. Paste a link and press **Load**. The sections, page map and timeline show up
   first; a live preview follows a few seconds later.
2. Choose the motion and speed on the left.
3. The video pauses where each section begins. Long pages make longer videos; turn
   off **Show every section** to cut them. Other choices are under **Pauses**.
   Drag a marker on the page map to move a stop. That turns the suggestions into
   your own stops, which you can add, remove and fine-tune.
4. Under **Start & end**, choose how long the page stands still at the top and the
   bottom, and whether to **record the preloader** first: a fresh visit with the loading
   animation and the way the page opens, then a short delay, then the scrolling.
   **Perfect loop** scrolls back to the top at the end, so the video can repeat without
   a jump.
5. Under **Format**, choose whether the site is laid out for a phone, a tablet, a
   computer, or a width of your own, and the size of the video.
6. Under **Frame**, put the page inside a browser window, a phone or rounded corners, on
   a colour, a gradient or a picture of your own.
7. Under **Extras**, choose whether each section is also saved as a short clip, as a PNG
   or JPG picture, or as a GIF. The whole video can be a GIF, too.
8. Press **Add to the queue**. The video keeps these settings, so you can go on to
   the next format or website right away.

#### Motion

A small graph shows how the page will move, with a dot that moves the same way.

- **Smooth**, **Gentle** and **Glide in** have a **Curve strength**: 0% is a constant
  speed, 100% is the standard curve, 200% starts and stops much softer with a faster
  middle. **Steady** is always a constant speed.
- **Custom** is a curve you draw yourself. Press **Edit the curve** to drag its two
  handles, type the four numbers, or paste a curve from Framer, Figma or CSS, such as
  `0.44, 0, 0.56, 1`. There are ready-made curves, and you can save your own by name.
- **Spring** goes slightly past each section and settles. Set its **Bounce** and
  **Settle time**.
- The speed goes from 50 to 6,000 pixels per second: use the slider or type a number.
  **Same time per move** gives every move the same length instead, however far it is.

### Screenshots without a video

Switch from **Video** to **Screenshots** at the top left. It works for one website and
for many.

- **Hero only** takes one picture of what the page opens on, **Every section** one of each
  section. Both wait until the loading animation is over and everything has appeared.
- Choose as many sizes as you like: 16:9, 4:3, 1:1, 4:5, 9:16, 1200 × 630 for link
  previews, and sizes of your own with a name. The site is really laid out in each size, so
  nothing is cropped.
- PNG or JPG, with **Double sharpness** if you need more pixels. Frames work here, too.

### Many websites

Paste a list of links and choose the screens: phone, tablet, computer, or any widths
you type. Every link is added to the queue once for each screen, all with the same
settings.

**Find all pages of a site** makes the list for you. Enter one link, and it looks at the
site’s own list of pages (its sitemap) and at the links on that page. Many similar pages,
such as blog posts, are folded into one row with the first of them ticked. Tick what you
want and add it to the list. Pages that nothing links to can’t be found.

### Setups

Press **Setups** at the top right to save everything that is set right now under a name,
such as “Shorts” or “Client videos”, and go back to it in one click. A setup works for one
website and for many. It can be renamed, replaced with the current settings, or saved as
a file to use on another computer.

### Queue

Press **Render** to make everything in the queue, one video after the other. You can
keep setting up more videos meanwhile; they join in. A video that is still waiting can
be changed with the pencil. A link that fails doesn’t stop the rest, and you can try
the failed ones again. The queue is remembered when you close the app.

The computer stays awake while the queue is running. Turn on **Sleep when finished** to
put it to sleep afterwards: you get a minute to say no, and the switch is off again next
time. Computers that can’t sleep hibernate instead. (Only in the desktop app.)

Every render gets a folder of its own in **Videos\Website Scroll Videos**. **Change
folder** picks another place for new videos; the ones you have stay where they are.

```text
2026-12-31 10.42\
  example\
    example.com-scroll-1080p-60fps.mp4
    clips\      01-welcome.mp4, 02-our-work.mp4, …
    pictures\   01-welcome.png, 02-our-work.png, …
    gifs\       01-welcome.gif, …, example.gif
```

If a page is made in several sizes, they share its folder, and the clips and pictures
say which size they belong to: `clips-9x16-screen390-60fps`. A page too short for
pauses gets pictures of its top and its end, and no clips. Without clips and pictures,
the videos are saved side by side, without folders. To see all full videos of a render
at once, search its folder for `*scroll*.mp4` in File Explorer.

Screenshots of only the hero all go in one folder, named by site and size, so you can
select and upload them together. With every section, each page gets a folder:

```text
2026-12-31 11.05\
  example-16x9-1920x1080.png
  example-4x5-1080x1350.png

2026-12-31 11.20\
  example\
    16x9-1920x1080\   01-welcome.png, 02-our-work.png, …
    4x5-1080x1350\    01-welcome.png, 02-our-work.png, …
```

### Let an AI do it

The app can be used by AI apps that support MCP, such as Claude. Press **Use with an
AI** and copy the text for your AI app. Then ask for what you want, for example:

> Record example.com and example.com/pricing for phone and computer, pausing on each
> section.

> Take hero screenshots of these ten links, 1600 × 1200 and 1080 × 1350, in a browser frame.

> Find all pages of example.com and record the five most important ones.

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
- The window is made for a laptop: nothing scrolls, and everything shrinks along with
  a smaller window.
- Settings are remembered. Temporary files are cleared an hour after use and at
  every start.

## How it is built

| Folder | What it does |
| --- | --- |
| `shared/timeline.ts`, `shared/easing.ts` | All timing: curves, pauses, clip length. Used by both the preview and the recorder, so they always agree. |
| `server/inpage/page.js` | Runs inside the page: finds the sections and where to stop for each. |
| `server/inpage/clock.js` | Runs inside the page: replaces its clock, so time moves one frame at a time. |
| `server/chrome.ts` | Opens pages and draws single frames. |
| `server/find.ts` | Finds all pages of a website. |
| `server/record.ts` | Measures pages, records the preview and the video. |
| `server/tools.ts` | Downloads Chrome and ffmpeg the first time. |
| `server/shots.ts` | Takes pictures without a video. |
| `shared/frame.ts`, `server/cover.ts` | Draws the frame and background around the page. |
| `server/queue.ts` | The queue: makes everything one after the other, with clips, pictures and GIFs. |
| `server/save.ts`, `server/folder.ts` | Names and folders of the finished files. |
| `server/mcp.ts` | Lets an AI app make videos (MCP). |
| `desktop/` | The desktop app’s window, saving and notifications (Electron). |
| `src/` | The interface (React, Tailwind, shadcn). |
| `src/lib/indonesian.ts` | Every text in Indonesian. |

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

## Bahasa Indonesia

Aplikasi ini mengubah halaman website menjadi video MP4 yang discroll dengan halus.
Semuanya dibuat di komputer kamu sendiri. Bahasanya mengikuti Windows, dan bisa diganti
dengan tombol **EN / ID** di kanan atas.

1. Unduh dan buka [file instalasinya](https://github.com/syahrulmiftah/Smooth-Scroll/releases/latest/download/Website-Scroll-Video-Setup.exe).
   Kalau Windows memberi peringatan, pilih **Info selengkapnya**, lalu **Tetap jalankan**.
2. Di **Satu website**, tempel link lalu tekan **Buka**. Atur gerakan, jeda, dan format.
   Gerakan **Kustom** memakai kurva buatan sendiri, dan **Pegas** sedikit memantul.
   Di **Awal & akhir**, animasi loading halaman bisa ikut direkam.
   **Loop sempurna** membuat videonya berulang tanpa lompatan. Di **Bingkai**, halaman
   bisa dimasukkan ke jendela browser atau HP dengan latar belakang.
3. Di **Ekstra**, tiap bagian halaman bisa disimpan juga sebagai klip pendek, gambar PNG
   atau JPG, dan GIF. Kalau hanya butuh gambar tanpa video, pilih **Screenshot** di kiri
   atas: hero saja atau semua bagian, dalam banyak ukuran sekaligus.
4. Tekan **Tambah ke antrean**, lalu lanjut ke website berikutnya. Untuk banyak link
   sekaligus, pakai **Banyak website**. **Cari semua halaman website** membuat daftar
   halamannya dari satu link saja. Semua pengaturan bisa disimpan sebagai **Preset**.
5. Di **Antrean**, tekan **Render**. Hasilnya ada di folder
   **Video\Website Scroll Videos**, satu folder untuk tiap website. Tekan
   **Ganti folder** untuk menyimpan video baru di tempat lain. Dengan **Tidurkan komputer
   setelah selesai**, komputer akan tidur begitu semuanya selesai.

## Safety

The app only accepts connections from your own computer. Don’t put it on a public
server as it is: it opens any link it is given, and has no accounts or limits.

## Licence

[MIT](LICENSE). The installed app lists the licences of what it
contains in `resources/LICENSES.txt`. ffmpeg and Chrome are downloaded separately and have their own
licences.
