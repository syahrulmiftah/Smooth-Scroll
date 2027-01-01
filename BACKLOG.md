# Feature backlog

Features to build later, together in one go. Nothing here has been built yet.
**Agreed** means it was asked for. **Suggested** waits for a yes or no.

## Agreed

### 1. Record the preloader

A switch, **Record the preloader** (off by default), with a **Delay** in seconds.

1. The site opens fresh, as a first-time visitor sees it.
2. The preloader and the opening animation are recorded until they finish.
3. The page holds still for the delay.
4. The regular scrolling video starts.

- Works for one website, many websites, the queue and AI apps.
- The page's clock has to be controlled from the very first moment. Test this on real
  Framer templates first. If it isn't smooth, stop and report before building the rest.
- If the end can't be detected, scrolling starts after about 12 seconds.
- Preloaders that follow real download progress can vary in length between recordings.
- First version: the preview in the app still shows only the scrolling part.

### 2. Custom curve (bezier)

A fifth motion, **Custom**, next to Smooth, Gentle, Glide in and Steady.

- A graph with two handles to drag, and four number boxes for exact values.
- Values can be pasted from Framer, Figma or CSS, such as `0.44, 0, 0.56, 1` or
  `cubic-bezier(0.44, 0, 0.56, 1)`, and copied out again.
- Opens with a curve close to the motion that was selected before.
- Curve strength is off for this motion, because the handles replace it.

### 3. Spring curve

A sixth motion, **Spring**: the page arrives at a section, goes slightly past it and settles.

- Two sliders: **Bounce** (0% is no overshoot) and **Settle time**.
- A low bounce by default. Scrolling moves the whole screen, so a strong one looks shaky.
- No overshoot at the very top or bottom, where there is no page left to show.
- Each move still ends exactly on its section, and the pause starts once it has settled.

### 4. Live curve preview (small)

A dot that moves with the curve, next to a graph of the speed, so a curve can be judged
without playing the whole video.

### 5. Ready-made curves and "My curves" (small)

Presets such as Soft, Snappy, Cinematic and Slow finish. Own curves can be saved with a
name and used again, also for many websites.

### 6. Same time for every move (small)

Every move between sections takes, for example, 1.2 seconds, whatever the distance. Now a
long section takes longer, because the speed is fixed. Gives an even rhythm.

### 7. More range for the scroll speed (small)

Now 250 to 2,000 px/s. New range: 50 to 6,000 px/s.

- The slider has to stay precise at low speeds, so its steps grow with the speed. An exact
  number can be typed as well.
- Every move takes at least 0.6 seconds now, which would cancel out most of the high speeds.
  Lower that limit too, and check that fast moves still look smooth.
- Very slow speeds make long videos. Show the new length right away, as now.
- AI apps get the same range.

### 8. Export to GIF (small to medium)

A switch under Extras, **Also save as GIF**, next to the clips and pictures.

- Made from the finished video with the ffmpeg the app already has, so nothing is recorded
  twice. The MP4 is always kept.
- Choices: the whole video, each section's clip, or both; width (480, 720 or 1080 px);
  frame rate (10, 15 or 25 fps). Default: section clips, 720 px, 15 fps.
- GIFs are big and have at most 256 colours. Show the real file size afterwards, and warn
  before making one of a long video.
- GIFs loop forever. They go in the site's folder, in `gifs`.
- Works for one website, many websites, the queue and AI apps.

### 9. Screenshots only, in bulk (medium)

Pictures of each website, without making a video: only the hero, or every section. Many links and many sizes at once.

- Choose what to make: **Video** or **Screenshots only**. For screenshots, choose **Hero only**
  or **Every section**. Works for one website and for many.
- Every section uses the same section detection as the pauses in a video, and waits until
  each section has finished appearing.
- Tick any number of sizes: 16:9, 4:3, 1:1, 4:5, 9:16 and 1200 × 630 (link previews), plus
  own sizes in pixels. Own sizes can be saved with a name, such as the platform they are for.
- The site is really laid out in each shape, not cropped, so nothing important is cut off.
  The screen width (phone, tablet, computer or own) decides which layout is used.
- Taken after the preloader and the opening animation, with cookie banners hidden.
- PNG or JPG, and an option for double sharpness.
- Hero only: all pictures of a run go in one folder, named by site and size, so they can be
  selected and uploaded together: `alderco-16x9-1920x1080.png`.
- Every section: a folder for each site, and in it one for each size if there are several:
  `alderco\16x9-1920x1080\01-welcome.png`.
- No platform presets for now: the user doesn't know yet which platforms.
- Goes through the queue, and AI apps can use it too.

### 10. Device frame and background (medium)

Puts the video or screenshot inside a browser window, a phone or a plain rounded frame, on a
background.

- Background: a colour, a gradient or an own picture. Sliders for the space around the frame,
  rounded corners and shadow.
- The frames are drawn by the app itself: no brand logos or copied device pictures.
- The size of the finished video stays what was chosen; the site gets smaller inside it.
- Shown in the preview. Also for screenshots, clips and GIFs. Off by default.

### 11. Saved setups (small)

Save all settings under a name, such as "Shorts" or "Marketplace", and apply them in one click.

- Rename, replace and delete. For one website and for many.
- Can be saved as a file and opened on another computer, to prepare them for someone else.
- Build this after the features that add settings, so that it covers all of them.

### 12. Find all pages of a site (medium)

Paste one link, and get a list of the site's pages to tick and add to the queue.

- Found through the site's sitemap and the links on the page. Only pages of the same site.
- Many similar pages, such as blog posts, are grouped, with one of them ticked.
- Pages nothing links to can't be found.

### 13. Perfect loop (small)

Scrolls back to the top at the end, so that the video or GIF repeats without a jump.

- A switch, with a setting for how fast it goes back. Adds to the length of the video.
- Animations on the page may not be exactly where they began, so the first and last picture
  can differ slightly. A very short fade hides that.
- With the preloader recorded, the loop can't be seamless. Say so when both are on.

### 14. Sleep when finished (small)

A switch in the Queue that puts the computer to sleep when everything has been made.

- Off again after every use, so it never comes as a surprise.
- Shows a one-minute countdown with a Cancel button first.
- Also keeps the computer awake while the queue is running.

## Suggested: more for curves

In the order I would build them.

### A. Slow drift during pauses (medium)

Instead of standing completely still at a section, the page keeps moving very slowly.
Gives a more filmed look. Needs care so that section pictures and clips still line up.

### B. Own curve for the first and last move (medium)

For example a soft start at the top and a long, slow finish at the footer.

Left out on purpose: a separate curve for each section. It makes the app a lot more
complicated, and can't be used for a list of links.

## Set aside earlier

- **Faster lists:** record two videos at once. Measure first whether it really helps, while
  nothing else is running.

## Not decided

- **One Screen size setting** instead of Screens and Format: presets that only fill in a
  width and height in pixels, plus a quality choice (Standard or 4K).

## For everything above

- English and Indonesian.
- Nothing scrolls on a laptop screen. The Motion panel is nearly full, so the curve graph
  may need a window of its own.
- The preview and the finished video use the same curve.
- Settings are kept with each video in the queue, and AI apps can use them too.
