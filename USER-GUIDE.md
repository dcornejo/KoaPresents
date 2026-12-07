<!--
SPDX-FileCopyrightText: 2026 David Cornejo
SPDX-License-Identifier: Apache-2.0
-->

# KoaPresents User Guide

Preliminary guide for the people who set up accounts, create presentations, and run a show. One person can fill several roles using the same account.

- [Administrators](#administrators)
- [Creators](#creators)
- [Operators](#operators)

## Administrators

The **Admin** permission gives access to [User Management](http://127.0.0.1:4173/users). Assign **Edit** for slide and playlist work and **Run** for live controls. Permissions can be combined. An account with Admin alone can manage users from User Management.

### Set up the server and accounts

1. For a new installation, build the application and run `npm run create-admin -- admin` in the KoaPresents project directory. Choose a password when prompted. The first account gets Admin, Edit, and Run. Start the server with `npm start`.
2. Open **User Management**, choose **Add user**, enter a username and initial password, and select their permissions. New passwords must be at least 12 characters.
3. Use an account's **Edit** button to change permissions, reset its password, or disable it. Keep at least one active administrator. Disabling an account or resetting its password ends its existing sessions.
4. Give your team the address of the server. The default address, `http://127.0.0.1:4173`, works on the server computer. Use its configured HTTPS address on other devices. Allow WebSocket traffic through the reverse proxy for live updates and video signaling.

### Manage access and backups

Local, Remote program, Stage, and Video inputs require **Run**. The ordinary Audience display is open to anyone who can reach the server, so use it only for material you are ready to share. Stage includes speaker notes.

Use a `.koaprod` file to move production content between servers. For a full server backup including accounts, stop the server and copy the complete data directory, including any SQLite sidecar files. Keep the backup in a location only administrators can access.

## Creators

Use an account with **Edit** permission to create presentations, build a playlist, manage media and fonts, and download a production. Add **Run** permission if you will also rehearse on the live outputs.

- [Presentations and playlists](#create-a-presentation-and-build-the-rundown)
- [Slide layers](#choose-the-right-slide-layers)
- [Layout and arrangement](#lay-out-and-arrange-objects)
- [Media and fonts](#prepare-media-and-fonts)
- [Motion and speaker notes](#set-timing-and-write-speaker-notes)
- [Output design and handoff](#design-for-local-and-remote-and-hand-off-the-production)
- [Planned features](#features-on-the-roadmap)

### Create a presentation and build the rundown

A **presentation** holds slides in order. A **playlist** is an ordered rundown of presentations. The same presentation can appear in several playlists. An edit to a shared presentation shows up in every playlist that uses it.

1. In the [operator console](http://127.0.0.1:4173/operator), choose the plus button beside **Presentations**, name the presentation, and save it.
2. Choose **Add slide**. Enter a **Slide name** that makes the cue easy to find, such as “Chorus 2” or “Offering announcement.” Add a text layer for any words the audience should see.
3. Build the slide using the layer tools, then select **Save slide**. Use the pencil on a thumbnail to reopen the slide. Use **Edit presentation** to rename the presentation or move its slides up or down.
4. Choose the plus button beside **Playlists**. In the playlist editor, use **Add presentation**, then use the arrows to set the order. Use the remove button to take a presentation out of this rundown. It stays in the presentation library. Choose **Save playlist** when the running order is ready.

### Choose the right slide layers

Each slide is a 16:9 canvas. A layer is a resizable box that holds one kind of content. Use **Add … layer** in the slide editor, then select the layer to open its settings.

- **Text** — Enter the visible copy in **Layer text**. Choose a font, size, color, alignment, and line spacing. Bold, italic, and underline apply to the whole box. For bullets or numbering, put each item on a separate line and choose a **List style**. Use separate boxes when different passages need different formatting.
- **Image** — Choose a **Layer image** from the library or upload one there in the editor. **Contain** shows the whole image inside the box. **Cover** fills the box and can crop the edges. Use **Image description** to describe meaningful graphics.
- **Video** — Choose an uploaded or linked item from **Layer video**, or upload a file from the editor. The clip starts muted when the slide is taken live. Use **Loop video** for repeating footage and choose **Contain** or **Cover** for the frame.
- **Fill and shape** — A fill is a solid color or two-color gradient. For a gradient, set the start color, end color, and angle. Use **Fit slide** and move the fill behind the other layers to make a backdrop. Shape layers add rectangles, rounded rectangles, ellipses, triangles, diamonds, arrows, or lines. Rectangles, rounded rectangles, and ellipses can also have an outline.
- **Table** — Edit the cells directly and use **Add row** or **Add column**. You can also open **Paste tab-separated cells** and paste a range copied from a spreadsheet. Turn on **Header row** for column labels and choose its color. A table supports up to 12 rows and 8 columns.
- **Chart** — Use one label and numeric value per line, for example `Attendance, 42`. A tab can also separate the label and value. KoaPresents draws a horizontal bar chart with a zero baseline. Negative values extend to the left. Choose the bar color in the layer settings.

### Lay out and arrange objects

1. Start blank or choose **Starter layout** for a cover, two columns, or image and text. A layout inserts ordinary editable layers. Applying one to a populated slide replaces its layers after confirmation.
2. Select a layer on the canvas or by name in the layer list. Drag to move it, and drag the lower-right handle to resize it. Enter **Left**, **Top**, **Width**, or **Height** as slide percentages when you need an exact position.
3. Use **Align to slide** to position an object against an edge or centerline. Use **Rotation** to turn it and **Duplicate layer** to copy its content and settings.
4. The top item in the layer list is in front. Use the arrows to change the stack. Lower **Opacity** for translucent artwork or use the eye button to hide a layer while keeping it editable. If you change a layer's **Content type**, the box keeps its geometry and the old content is replaced.

### Prepare media and fonts

Open [Libraries](http://127.0.0.1:4173/library) to prepare assets before editing. The **Media** tab lets you search and filter the shared library. **Upload media** accepts JPEG, PNG, GIF, WebP, MP4, and WebM files up to 64 MiB each. Items can be reused across slides. The operator can also cue media independently of a slide, or use an image as a live background.

Use **Add video link** for a direct HTTPS MP4 or WebM URL, a YouTube video, or a Vimeo video. Name the item as it should appear in the media picker, save it, and preview it. Playback depends on the source remaining reachable and, for hosted players, on the provider's embed and autoplay settings. Use an uploaded file for offline playback.

Open the **Fonts** tab to preview the built-in and imported fonts using your own sample text. Choose **Browse Google Fonts**, find a family, then enter its exact name and select **Import font**. The server needs internet access for the import. Once saved, the font appears in the slide editor's **Font** menu and is served locally.

### Set timing and write speaker notes

- **Slide transition** — In **Transition into this slide**, select Cut, Fade, Push left, or Push right. The setting belongs to the incoming slide. A saved slide uses a 300 ms fade by default. Set a timed transition between 100 and 3000 ms. The first cue onto an empty output appears immediately.
- **Object entrance** — Select a layer and open **On cue**. Choose Fade in or Rise in, then set the delay and duration in milliseconds. The delay starts when the slide goes live. For example, use a 500 ms delay to bring in a caption after a headline. Object motion and the slide transition can overlap.
- **Speaker notes** — Use the **Speaker notes** field for instructions such as “Wait for the leader to finish the verse.” The protected Stage view shows current and upcoming slide text and current notes. The audience artwork shows the slide's visible layers.

### Design for Local and Remote and hand off the production

For song lyrics, place words in their own text layer. Put any full-slide color or artwork in separate layers. That lets the operator show the complete slide on **Local** and choose **Text layers only** on **Remote program** to show lyrics over a live camera. Confirm the text is legible over the expected video and that independently cued media or background layers are out of the way.

Review the layout in the editor and use the [slide demos](http://127.0.0.1:4173/demo) to see example transitions, entrances, and layer visibility. Rehearse with the operator on the actual displays, especially for linked video and motion. Saving a slide that is already live preserves the on-air version until the operator takes it again.

In [Production](http://127.0.0.1:4173/production), choose **Download production**. The `.koaprod` file carries presentations, playlists, uploaded files, imported fonts, and output-layer settings. Linked clips travel as URLs, and the operator reconnects live cameras and sets their routes at the venue. Restoring requires **Edit** and **Run**, replaces the destination show content, and clears the live outputs, so restore before rehearsal.

### Features on the roadmap

These are design directions for future releases. The workflows above are available today.

- **PowerPoint import and reusable templates** — Import would bring existing decks into the editor. Templates would help a team reuse a consistent design across productions. Today, rebuild needed slides with editable layers or use a starter layout for a new slide.
- **Output presets, timers, and macros** — Output presets would recall commonly used layer combinations. Timers would support countdown cues. Macros would run several show actions together. Today, the operator sets the Local and Remote layers individually, and Stage offers a clock.
- **Professional video, automation, and broadcast** — The roadmap includes NDI and SDI for video equipment, MIDI and OSC for external controllers, and expanded audio mixing, streaming, and recording. The current video workflow uses browser camera or window capture, with meeting audio handled in Zoom or the venue system.

## Operators

The **Run** permission lets you take cues live, route video, and open the protected outputs.

### Set up and rehearse

1. Open [Local](http://127.0.0.1:4173/local) on the venue display, [Remote program](http://127.0.0.1:4173/remote) on the computer sending the meeting feed, and [Stage](http://127.0.0.1:4173/stage) where presenters can see their notes. Use the fullscreen control or your browser's fullscreen shortcut.
2. Open [Video inputs](http://127.0.0.1:4173/inputs) and give each source a recognizable name. Choose **Add camera** for a camera or **Share window or screen** to capture a window such as a pinned Zoom participant. Keep this page open. Capture requires localhost or HTTPS.
3. In the console, use **Program mixes** to choose a video source and slide overlay for Local and Remote independently. Check each output in the console preview and on its actual display.
4. For Zoom, share the Remote program window or send it through OBS Virtual Camera. Keep microphones and meeting audio in Zoom or the venue audio system. Check the results with a remote participant before the show.

### Take lyrics live over the song leader

1. For **Local**, select **No live video** and **All slide layers**. For **Remote program**, select the song leader camera and **Text layers only**.
2. If a separately cued background or media item covers the camera, turn off that layer for Remote. The slide text remains over the video.
3. Take a lyrics slide. Both outputs follow that cue. To show a wide shot on Local, select the wide camera there and choose **Hide slides**. Remote keeps its own source and overlay.

### Run cues and recover

- Select a playlist, then click the first slide thumbnail to take it live. **Previous** and **Next** follow the live rundown. Clicking the playlist by itself browses its contents.
- Use **Live layers** to clear an overlay or media item independently. **Blackout** takes the visual program outputs to black. The Stage confidence view stays available.
- If a camera disappears, check the capture tab and connection. Select **No live video** or an alternate source while it is unavailable. Captured inputs are video-only.
- Restore a production before going live. Restore requires both **Edit** and **Run**, replaces the current show content, and clears the live outputs. The destination server keeps its accounts. Download a copy of the current production first if you need it.
