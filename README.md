<!--
SPDX-FileCopyrightText: 2026 David Cornejo
SPDX-License-Identifier: Apache-2.0
-->

# KoaPresents

KoaPresents is a self-hosted operator console for running a live slide show from one browser while audience and stage displays follow on their own browsers. It ships with a sample rundown so you can try the full workflow immediately.

Read the [KoaPresents User Guide](USER-GUIDE.md) for administrator, creator, and operator workflows.

## Help wanted

Right now, I'd especially appreciate a review of [USER-GUIDE.md](USER-GUIDE.md). Please try the documented features and flag anything missing, unclear, or different from what the software actually does. I gladly welcome [issues](https://github.com/dcornejo/KoaPresents/issues) and [pull requests](https://github.com/dcornejo/KoaPresents/pulls).

KoaPresents is very early, unproven software. Use it at your own risk.

KoaPresents runs in a browser today. It's still unclear whether a web application can meet the project's live video needs. Some or all of the project may eventually become a native application. Code that produces a binary will be written in Rust.

## Run locally

Install Node.js 24.12 or newer and open a terminal in this directory.

```sh
npm ci
npm run build
npm run create-admin -- admin
npm start
```

- **Operator console** — [http://127.0.0.1:4173/operator](http://127.0.0.1:4173/operator) (also available at `/`)
- **Audience** — [http://127.0.0.1:4173/audience](http://127.0.0.1:4173/audience)
- **Local mix** — [http://127.0.0.1:4173/local](http://127.0.0.1:4173/local)
- **Remote program mix** — [http://127.0.0.1:4173/remote](http://127.0.0.1:4173/remote)
- **Video inputs** — [http://127.0.0.1:4173/inputs](http://127.0.0.1:4173/inputs)
- **Stage** — [http://127.0.0.1:4173/stage](http://127.0.0.1:4173/stage)
- **Font and media libraries** — [http://127.0.0.1:4173/library](http://127.0.0.1:4173/library)
- **Production save and restore** — [http://127.0.0.1:4173/production](http://127.0.0.1:4173/production)
- **User guide** — [http://127.0.0.1:4173/guide.html](http://127.0.0.1:4173/guide.html)
- **Slide demos** — [http://127.0.0.1:4173/demo](http://127.0.0.1:4173/demo)
- **User management** — [http://127.0.0.1:4173/users](http://127.0.0.1:4173/users)

Installation needs access to the package registry. The running application serves its own assets and needs no external services. For displays on other computers, start the server with `HOST=0.0.0.0 npm start` and substitute the server's LAN address for `127.0.0.1` in each URL. The audience URL is public to anyone who can reach the server. The operator console, stage notes, and user management require sign-in. The app serves HTTP and WebSocket connections by default. For use beyond loopback, terminate TLS at a reverse proxy, preserve the browser's Host header, forward WebSocket upgrades, and start KoaPresents with `SECURE_COOKIES=1`.

`HOST` defaults to `127.0.0.1`, `PORT` to `4173`, and `DATA_DIR` to `./data`. Use the same `DATA_DIR` for `create-admin` and the server. Run one server process per data directory. The database stores presentations, playlists, stage clock preference, uploaded media, user accounts, sessions, and the live output state. Use a production file for portable show content. For an offline backup that also includes accounts and sessions, stop the server and copy the data directory, including any SQLite sidecar files.

## Accounts and permissions

Run the initial administrator command once per data directory. It prompts for a hidden password of at least 12 characters. For scripted provisioning, supply `KOAPRESENTS_ADMIN_PASSWORD` through the command's environment. The initial account has all three permissions. Existing show data remains available after upgrading.

| Permission | Access |
| --- | --- |
| Admin | Create, disable, and re-enable accounts. Set permissions and reset passwords. |
| Edit | Create, rename, and reorder presentations and slides. Manage playlists and media, import fonts, and download productions. |
| Run | Take cues live, control layers and blackout, route live video, and open Local, Remote program, and Stage. |

Give each user any combination of the three permissions. Admin can assign permissions to accounts, including their own. KoaPresents keeps at least one active administrator. Changing another account, disabling an account, or resetting its password ends its existing sessions. Sessions expire after 12 hours.

## Run a show

1. Select a presentation from the sample playlist or create your own with the plus button beside **Presentations**. Use **Edit presentation** to rename or reorder a deck. Use **Add slide** or a slide's pencil button to edit slide objects and speaker notes. Saving an edit leaves a slide already on air as it was when taken.
2. Use the plus button beside **Playlists** to build a rundown, or use a playlist's pencil button to reorder its presentations. Click a slide thumbnail to take it live. **Previous** and **Next** follow the selected playlist across presentation boundaries. The left and right arrow keys also step the live cue when focus is outside interactive controls.
3. Upload JPEG, PNG, GIF, WebP, MP4, or WebM files, up to 64 MiB per file. Cue an image or muted looping video on **Media**, or set an image as the **Background**. Video playback requires a codec supported by each display's browser.
4. Use **Live layers** to clear the message, slides, media, or background independently. The audience compositor stacks them in that order from front to back. **Blackout** covers the audience output while the stage monitor continues to show the current and upcoming slide, notes, and optional clock.
5. Open the audience and stage addresses on their respective screens. Tab to the fullscreen control or use the browser's fullscreen shortcut. Displays automatically reconnect and catch up to the latest server state.

The React interface sends validated commands to a single Node.js server. The server commits changes to SQLite before broadcasting complete role-specific snapshots over WebSockets. The stage can display notes, while the audience feed receives only the live visual fields and the metadata for active media. Video viewers seek towards the cue's playback position when metadata permits. Playback is approximate across browsers.

## Design a slide

Open a slide with its pencil button. New slides start with an empty canvas. A slide name identifies the cue in the operator console. Add text, uploaded graphics or photos, uploaded video, or a solid or gradient fill. Each layer occupies its own box, and changing its content type keeps the box in place. Use the layer list or click a box in the preview to select it. Drag the selected box to reposition it and drag its lower-right handle to resize it. You can also enter exact percentages or choose **Fit slide**.

Text objects have their own font, size, color, alignment, bold, italic, and underline controls. Image and video layers support contain and cover sizing. Video plays muted when the slide goes live and can play once or loop. Use opacity, visibility, and the stacking controls to arrange the layers. Leave areas uncovered to show the independently cued live background or media beneath the slide. The stage monitor reads the visible text layers for its confidence view.

Upgrading converts existing slide text and backgrounds to editable boxes. Cue IDs, notes, and image references are retained. Older theme backgrounds and text placement are approximated in the new format. Saving an edit keeps the current on-air snapshot until that slide is taken again.

## Authoring tools

Use **Starter layout** to create a cover, two columns, or an image-and-text layout from editable layers. In the layer panel, insert shapes and arrows, edit table cells, or create a horizontal bar chart from a label and numeric value per line. Text layers support bullet and numbered lists, vertical alignment, and line spacing. Use the arrange controls to duplicate a layer, align it to the slide, rotate it, or change its stacking order.

Use **On cue** to give an object a timed fade or rise entrance. The delay starts when the slide is taken live. Reduced-motion browsers display the object immediately.

## Slide transitions

In the slide editor, choose **Transition into this slide**. **Fade** is the default at 300 ms. Choose **Cut** for an immediate change, or **Push left** or **Push right** to move both slides. The setting belongs to the incoming slide and works when the operator clicks a thumbnail or steps through the rundown. Timed effects support 100–3000 ms.

The audience display and operator preview show the transition. The stage monitor updates its cues immediately, and the independent live background, media, and message layers stay in place. The first cue after clearing the slides is immediate. Blackout takes effect immediately, and browsers with reduced motion enabled skip the animation.

## Font and media libraries

Choose **Libraries** in the operator console. The **Media** tab searches and filters uploaded images and videos. You can preview them, upload additional files, and choose them in a slide editor. Choose **Add video link** to add a direct HTTPS MP4 or WebM URL, a YouTube video, or a Vimeo video. Linked video can be cued in the media layer or used inside a slide. The display loads it from its host, so it depends on network access, browser playback support, and the provider's embed and autoplay settings. Provider players start independently on each display. Upload a video file for offline operation.

The **Fonts** tab previews the included and imported fonts. Use **Browse Google Fonts** to find a family, then enter its exact family name and choose **Import font**. The server connects to Google on import and stores the web fonts in SQLite. Afterward the app serves them locally and they appear in the slide editor's font menu. It requests regular, bold, and italic styles where available. Google Fonts families that support fewer styles may use browser-synthesized formatting.

The bundled fonts include DM Sans, Source Serif 4, and IBM Plex Mono. Their licenses are in `public/font-licenses`.

## Local and remote video

Use an account with **Run** permission on the operator, capture, and output browsers. Open **Video inputs** on the computer connected to the cameras. Select a camera, give it a name, and choose **Add camera**. You can also capture a window, browser tab, or display via **Share window or screen**, depending on the browser. Keep the input page open. Capture needs localhost or HTTPS, including when you open it on another machine.

Each of the two **Program mixes** in the operator console has its own video source and layer controls. For congregational singing, choose **No live video** for Local and send the leader camera to Remote. Set the Remote slide overlay to **Text layers only** to let the camera show through an otherwise opaque slide. Disable Remote's **Background** or **Media** if those live layers are covering the camera. Route a room-wide camera or a captured participant window to either program as needed. The output still follows the same slide cues. Each mix can be previewed in the console and opened in its own browser window. The public Audience output always carries the regular presentation feed.

Live video uses browser-to-browser WebRTC with the server handling signaling. This version is for a small number of displays on the production machine or a reachable LAN. It has no media relay for restricted networks. Camera and window capture are video-only. Keep microphones and meeting audio in Zoom or the venue audio system.

### Connect to Zoom

For a simple setup, pin a participant in a Zoom window and capture that window as a named input. For multiple isolated participant feeds, ZoomISO on a supported Mac or Zoom Rooms NDI can provide separate outputs. Use a compatible capture tool to surface each isolated output as its own window or camera device, then add each separately in Video Inputs. KoaPresents works with the resulting windows or camera devices, and does not connect to the Zoom meeting or ingest NDI directly.

For the return feed, share the Remote program browser window in Zoom, or capture that window in OBS and select **OBS Virtual Camera** in Zoom. Avoid selecting the meeting's own return video as an input to the Remote program.

- [ZoomISO setup and requirements](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0089190)
- [Zoom Rooms NDI](https://support.zoom.com/hc/en/article?id=zm_kb&sysparm_article=KB0067872)
- [OBS Virtual Camera](https://obsproject.com/kb/virtual-camera-guide)

## Save and restore a production

Open **Production** from the operator console and choose **Download production**. The `.koaprod` file contains presentations, playlists, the media library with uploaded file bytes, imported Google Fonts with their local font files, and stage and program-layer settings. Live camera connections and routes are session-specific. Built-in fonts are supplied by KoaPresents. Linked videos are saved as references to their sources.

Use **Restore production** on this or another compatible KoaPresents server. The restore validates the file before committing replacement data and then clears the live layers. User accounts and sessions stay on the destination server. Saving requires Edit. Restoring requires both Edit and Run. The production file limit is 1 GiB.

## Slide demos

The public demo gallery includes three sample slides. Switch between them to see transitions, use **Replay cue** to run object entrances again, or toggle individual layers. The gallery uses its own bundled media and runs independently of the live show.

## Verify

```sh
npm test
npx playwright install chromium
npm run test:browser
```

Set `CHROME_CHANNEL=chrome` to use an installed Google Chrome. The browser test expects a production build and starts a temporary local server on port 4193 with isolated data. Server tests cover role enforcement, administrator retention, session revocation, command validation, playlist navigation, output snapshots, media byte ranges, independent clearing, and process restart persistence. Set `TEST_GOOGLE_FONTS=1` to include a real Google Fonts import in the server and browser checks. The browser test drives the operator, stage, and audience in separate browser contexts, including creating an editor account, restricted access, presentation reordering, image display, and WebM playback.

## License

Copyright © 2026 David Cornejo. KoaPresents is licensed under the [Apache License, Version 2.0](LICENSE). See [NOTICE](NOTICE) for attribution and [bundled font licenses](public/font-licenses) for third-party font terms.

## Credits

- Coding by ChatGPT
- Prompted by David Cornejo
