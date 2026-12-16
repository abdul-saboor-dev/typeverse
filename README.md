# Typeverse


**Live preview:** https://devjunex.github.io/typeverse/

**Type. Watch worlds grow.**

Typeverse is a living-typography experience by **DevJunex**. Type a word or phrase and a generated world grows around the letters. This first prototype implements the **Bloom** world: one rose species with petal folds, companion buds, seed pods, dew, layered lanceolate leaves, spiral tendrils, an organic weaving runner vine, distant foliage and an occasional butterfly visitor, grown deterministically around your text.

## Try it

- On first load, TYPEVERSE types itself into the garden, holds, then backspaces away. Tap or press any key to skip. Changing the background replays it faster in the new theme, then your words return exactly as they were.
- There is no type box. A blinking caret waits on the stage: just start typing, or tap the stage on mobile to open the keyboard.
- Press **Space** to separate words; vines do not connect across spaces.
- Press **Backspace** to remove characters.
- Press **Enter** to clear the garden. **Undo** brings it back.
- Drag across stems to prune them. A clean cut stub stays until Undo.
- Tap a flower and it pulses, shedding one petal. The garden leans subtly toward your pointer.
- Use **Regrow** to keep the same words with a new composition.
- Switch the **Background** independently from the world: Forest, Paper or Noir.
- Use **Share** to copy a link containing the text, background and seed.
- Download the artwork as **PNG** or **SVG**.

Cosmic and Neon Rain are planned worlds. They appear in the selector as disabled “coming soon” options in this prototype rather than being simulated with recoloured Bloom artwork.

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

- A **world theme** decides what grows, how it moves and how the user interacts with it. Bloom owns flowers, vines, sway and pruning.
- A **background theme** decides the environment and colour roles. Forest is a foliage-edged clearing, Paper a framed botanical print, Noir a lit stage. Each remaps text, artwork and interface colours for contrast without resetting the text or composition.

That separation will allow future combinations such as Cosmic on Paper or Neon Rain on Forest without treating every combination as a separate theme.

### Seeded scene generation

The engine creates a structured scene model from the text and seed. Each character owns one stable plant system seeded by its index, character and the garden seed, generated at a fixed type size in local coordinates. Appending or deleting characters never reshuffles existing plants; the whole garden, letters and plants together, is fitted to the viewport with a single smoothly transitioning transform. The same text and seed produce the same Bloom composition; Regrow changes the seed.

### SVG rendering and growth choreography

Typography and artwork are structured SVG, keeping the scene crisp and exportable as vector graphics. Each new character grows over about a second in sequence: the stem draws first, tendrils curl, leaves unfold from their stem attachments, and the flower opens last with a soft settle. Idle life is calm but perceptible: plants sway around their stem bases while flower heads bob and leaves flutter on their own phases. Backspace withers the removed plant, and pruning cuts individual stems or runner segments, which fall and fade.

Animation respects `prefers-reduced-motion`.

### Sharing and export

Share links encode text, background and seed in the URL. PNG export rasterises the SVG scene at a higher resolution. SVG export serialises the final grown scene, with animation classes and transient falling/withering growth stripped, and with its gradient definitions and font-family styling.

## Roadmap

1. **Bloom prototype**: current milestone.
2. **Cosmic world**: planets, constellations, orbits and gravity interaction.
3. **Neon Rain world**: rain, illuminated signs, reflections and glitch interaction.
4. **Poster studio**: square, portrait and landscape formats with animated export.
5. Additional backgrounds, saved creations and richer word-aware effects.
