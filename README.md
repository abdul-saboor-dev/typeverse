# Typeverse

![Typeverse Bloom roses and Cosmic planets](public/og-image.png)


**Live preview:** https://devjunex.github.io/typeverse/

**Type. Watch worlds grow.**

Typeverse is a living-typography experience by **DevJunex**. Type a word or phrase and a generated world grows around the letters. Two worlds are live. **Bloom** grows one flat irregular rose species with broken contour arcs, plain buds, narrow lanceolate leaves, spiral tendrils, and a weaving runner vine that runs past the word edges, with a butterfly that perches, plays with a visitor, and leaves through the screen edge. **Cosmic** makes each letter a gravity anchor: a tilted orbit threads the glyph, banded and ringed planets, cratered moons and sparkle stars ride the rings, constellation spans join letter to letter, a minimal deep-space sky with a quiet Milky Way band and dust lane sits behind the systems, and a comet visitor crosses the stage. Both are grown deterministically around your text, and switching world transforms the same words live.

## Try it

- On first load only, TYPEVERSE types itself on a blank screen. The moment the word is complete the whole screen UI pops up, then it backspaces away. Tap or press any key to skip. Changing the background switches the palette instantly and never replays the intro.
- There is no type box. A blinking caret waits on the stage: just start typing, caps included, or tap the stage on mobile to open the keyboard.
- Press **Space** to separate words. In Bloom the runner is cut before the gap; in Cosmic the space leaves an orbital gap and the next letter bridges it.
- Press **Backspace** to remove characters.
- Press **Enter** to clear the garden. **Undo** brings it back.
- Tap a Bloom rose to pop it with drops and call the butterfly visitor in from an edge. Tap a Cosmic planet to pulse it, ripple its orbit and call the comet visitor across the stage. A tap never edits the words and typing stays ready.
- In Bloom, drag across stems with the scissors cursor to prune them. In Cosmic, drag to bend gravity: systems lean toward the pointer and spring back on release. Backspace collapses a Cosmic system into stardust.
- Use **Regrow** to keep the same words with a new composition.
- Use **Tune** for the active world's signature motion only. Bloom presets are Still garden, Living garden and Playful garden; Cosmic presets are Still system, Orbital system and Eventful system. Any slider makes the preset custom. Bloom sets growth speed, bloom pop, garden sway, butterfly flight, visitor call, tap bloom, petal shed, prune pace and ambient bloom. Cosmic sets orbit speed, system drift, star twinkle, comet speed, visitor call, tap pulse, gravity spring, birth and collapse pace and nebula drift. Both panels can call their visitor now, include reset defaults and regrow, work inside Poster and Export loops, and travel in share links. Older visual-control links migrate safely and their visual fields are ignored.
- Switch the **Background palette** independently from the world with the two-tone dots: eleven palettes from Void Nebula and Rose noir to Paper, Midnight, Citrus, Orchid, Moss, Tomato, Butter, Blush and Mono. Beside the dots, **Minimal** keeps the flat palette colour and **Themed** adds the active world's signature motif tinted by that palette: Bloom's garden arch and horizon, or Cosmic's Milky Way sky. Palette and mode change instantly and your garden stays exactly as it was.
- Switch the drawing **Style**: Original, Cross-stitch or Crayon. Cross-stitch and Crayon each carry an intensity slider. The old Thread and Pen/Ink styles were removed; legacy links carrying them land on Original.
- Use **Share** to open the native share sheet on touch devices, or copy a link containing the text, world, palette, background mode, style and seed on desktop.
- Use **Export** for a looping MP4 (WebM where MP4 recording is unsupported, labelled honestly), a still PNG, or a vector SVG, in Screen, 1:1, 4:5, 9:16 or 16:9 frames. Format, frame and motion choices explain themselves, previews can pause or restart, and video exports can be cancelled without saving a partial file.
- Use **Poster** for a square poster studio with words, world, style, motion and palette controls in one panel, plus PNG, loop video and PNG frame zip exports with progress and cancel.
- Press the **?** button or **Ctrl+/** for help and keyboard shortcuts. Alt+B/C switch Bloom/Cosmic, Alt+S shares, Alt+R regrows, Alt+E exports, Alt+P toggles Poster, Alt+M toggles Minimal/Themed background and Alt+T opens the active world's controls and Alt+V calls its visitor. Plain typing always grows the garden.
- Typeverse can be installed as an app from supporting browsers. After the first visit, the shell, fonts and artwork chunks keep working offline; online navigations always check for the newest deploy first.

Neon Rain is a planned world. It appears in the selector as a disabled “coming soon” option rather than being simulated with recoloured artwork.

## Local development

```bash
npm install
npm run dev
```

Other commands:

```bash
npm test
npm run typecheck
npm run build
npm run preview
```

## Architecture

Typeverse is a React, Vite and TypeScript application with no heavy runtime dependencies.

### World and background are separate

- A **world theme** decides what grows, how it moves and how the user interacts with it. Bloom owns flowers, vines, sway and pruning. Cosmic owns planets, orbits, constellations and gravity.
- A **background theme** is a palette plus a staging mode. The palette colour is always the base. **Minimal** renders that colour flat, with no backdrop motifs, gradients or sky filters. **Themed** adds Bloom's arch, trellis, horizon and edge pollen or Cosmic's Milky Way, dust lane, nebula, aurora, stars and vignette, tinted from the selected palette's flower, vine, leaf and contour roles. Rose noir and Void Nebula keep authored signature values and remain the untouched defaults for Bloom and Cosmic. Once a palette is explicitly chosen, switching world preserves it and the mode. The eleven palettes remap the same colour roles for contrast without resetting the text or composition.

That separation allows combinations such as Cosmic on Paper or Bloom on Midnight without treating every combination as a separate theme. All three styles, Original, Cross-stitch and Crayon, redraw both worlds.

### Seeded scene generation

The engine creates a structured scene model from the text and seed. Each character owns one stable plant system seeded by its index, character and the garden seed, generated at a fixed type size in local coordinates. Appending or deleting characters never reshuffles existing plants; the whole garden, letters and plants together, is fitted to the viewport with a single near-instant transform, so recentring completes within about 120ms. The same text and seed produce the same composition in either world; Regrow changes the seed.

### SVG rendering and growth choreography

Typography and artwork are structured SVG, keeping the scene crisp and exportable as vector graphics. Each letter lands instantly, its stems draw along their path over about 190ms and its leaves unfold from their attachment over about 220ms, so the plant looks complete by about 250ms yet feels grown. The rose is the slow element: it blooms from a tiny bud dot at the stem tip, near full size around 400ms, overshooting to about 120 percent of final area near 650ms and settling by about 1.3s, with its contour arcs arriving last across 600 to 1600ms. A space cuts the runner, advances the caret and grows a fresh flower right after the gap. Idle sway is barely there, a few pixels over about 3 seconds. Backspace, Enter and pruning remove the letter instantly while the plant un-grows over about 150ms, flower shrinking to its bud, leaves folding and stems retracting, with no fade, droop or fall; Undo restores instantly with no replay. Pruning snips only the plant whose stem the scissors actually cross.

Tap bursts, visitor calls and panel press motion respect `prefers-reduced-motion`, and tap bursts never appear in exports. Animation respects `prefers-reduced-motion`.

### Sharing and export

Share links encode text, world, palette, style and seed in the URL. Themed background is the unmarked default; Minimal carries `bm=minimal`, so older links keep their signature backdrop. The document carries canonical, Open Graph and Twitter metadata with original Bloom/Cosmic artwork, a complete favicon and touch-icon set, and a web app manifest with Bloom and Cosmic shortcuts. A small service worker caches the shell, hashed chunks, fonts and icons for offline use while keeping navigations network-first, so updates are not trapped behind an old cache. Bloom is the unmarked default, Cosmic carries `w=cosmic`, so older links keep their meaning. PNG export rasterises the SVG scene at a higher resolution. SVG export serialises the final grown scene with animation classes stripped. Playfair Display and IBM Plex Mono are self-hosted under the SIL Open Font License (public/fonts), and exports embed Playfair as a data URI so exported letters keep their metrics on any machine. Loop video records through MediaRecorder, trying MP4 candidates first and falling back to WebM with an honest label when MP4 recording fails.

## Roadmap

1. **Bloom world**: live.
2. **Cosmic world**: live, planets, constellations, orbits and gravity interaction.
3. **Neon Rain world**: rain, illuminated signs, reflections and glitch interaction.
4. **Poster studio**: square, portrait and landscape formats with animated export.
5. Additional backgrounds, saved creations and richer word-aware effects.
