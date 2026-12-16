import { pick, range, rngFor } from './rng';

export const STAGE_WIDTH = 1600;
export const STAGE_HEIGHT = 900;

export type EntityType = 'flower' | 'rose' | 'tulip' | 'leaf' | 'fern' | 'bud' | 'butterfly';

export interface CharacterAnchor {
  char: string;
  index: number;
  x: number;
  y: number;
  width: number;
  line: number;
}

export interface SceneEntity {
  id: string;
  type: EntityType;
  characterIndex: number;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  layer: 'back' | 'front';
  colourIndex: number;
  centreIndex: number;
  phase: number;
  delay: number;
  variant: number;
}

export interface VineConnection {
  id: string;
  fromIndex: number;
  toIndex: number;
  path: string;
  leafPoints: Array<{ x: number; y: number; rotation: number; scale: number }>;
}

export interface BloomScene {
  text: string;
  seed: number;
  fontSize: number;
  anchors: CharacterAnchor[];
  entities: SceneEntity[];
  vines: VineConnection[];
  lines: number;
}

const NARROW = new Set("iljI.,'!|:;()[]{}");
const WIDE = new Set('mwMW@%&');

export function characterWidthFactor(char: string): number {
  if (char === ' ') return 0.34;
  if (NARROW.has(char)) return 0.3;
  if (WIDE.has(char)) return 0.92;
  if (/[A-Z]/.test(char)) return 0.72;
  if (/[0-9]/.test(char)) return 0.58;
  return 0.56;
}

function wrapText(text: string, maxUnits: number): string[] {
  const words = text.split(/(\s+)/).filter((part) => part.length > 0);
  const lines: string[] = [];
  let current = '';
  const units = (value: string) => [...value].reduce((sum, char) => sum + characterWidthFactor(char), 0);

  for (const word of words) {
    const candidate = current + word;
    if (current.trim() && units(candidate) > maxUnits) {
      lines.push(current.trimEnd());
      current = word.trimStart();
    } else {
      current = candidate;
    }
    // Extremely long single words are split so they never overflow the stage.
    while (units(current) > maxUnits && current.length > 1) {
      let cut = current.length - 1;
      while (cut > 1 && units(current.slice(0, cut)) > maxUnits) cut -= 1;
      lines.push(current.slice(0, cut));
      current = current.slice(cut);
    }
  }
  if (current || lines.length === 0) lines.push(current);
  return lines.slice(0, 4);
}

export function layoutText(text: string): { anchors: CharacterAnchor[]; fontSize: number; lines: number } {
  const display = text.length ? text : ' ';
  // First pass at a reference size decides wrapping; second pass fits the widest line.
  let lines = wrapText(display, 7.2);
  if (lines.length > 3) lines = wrapText(display, 9.5);
  const lineUnits = lines.map((line) => [...line].reduce((sum, char) => sum + characterWidthFactor(char), 0));
  const widest = Math.max(1, ...lineUnits);
  const byWidth = 1240 / widest;
  const byHeight = lines.length === 1 ? 300 : lines.length === 2 ? 205 : 150;
  const fontSize = Math.max(58, Math.min(268, byWidth, byHeight));
  const lineHeight = fontSize * 1.08;
  const totalHeight = lineHeight * (lines.length - 1);
  const anchors: CharacterAnchor[] = [];
  let globalIndex = 0;

  lines.forEach((line, lineIndex) => {
    const width = lineUnits[lineIndex] * fontSize;
    let cursor = STAGE_WIDTH / 2 - width / 2;
    const y = STAGE_HEIGHT / 2 + fontSize * 0.36 - totalHeight / 2 + lineIndex * lineHeight;
    for (const char of line) {
      const charWidth = characterWidthFactor(char) * fontSize;
      anchors.push({ char, index: globalIndex, x: cursor + charWidth / 2, y, width: charWidth, line: lineIndex });
      cursor += charWidth;
      globalIndex += 1;
    }
    // Account for the space consumed by wrapping where possible; indices only need stability.
    globalIndex += 1;
  });

  return { anchors, fontSize, lines: lines.length };
}

const ENTITY_TYPES: EntityType[] = [
  'flower', 'flower', 'rose', 'tulip', 'leaf', 'leaf', 'fern', 'bud', 'flower', 'leaf',
];

export function generateBloomScene(text: string, seed: number): BloomScene {
  const { anchors, fontSize, lines } = layoutText(text);
  const visibleChars = anchors.filter((anchor) => anchor.char.trim().length > 0);
  const density = visibleChars.length <= 6 ? 7 : visibleChars.length <= 12 ? 5 : visibleChars.length <= 24 ? 4 : 3;
  const entities: SceneEntity[] = [];

  for (const anchor of visibleChars) {
    const rng = rngFor(['bloom', seed, anchor.index, anchor.char]);
    for (let i = 0; i < density; i += 1) {
      const type = pick(rng, ENTITY_TYPES);
      // Bias artwork to the crown, shoulders and baseline so glyph centres stay readable.
      const zone = rng();
      let dx: number;
      let dy: number;
      if (zone < 0.42) {
        dx = range(rng, -0.62, 0.62) * anchor.width;
        dy = range(rng, -0.78, -0.48) * fontSize;
      } else if (zone < 0.72) {
        dx = (rng() < 0.5 ? -1 : 1) * range(rng, 0.38, 0.72) * anchor.width;
        dy = range(rng, -0.42, 0.08) * fontSize;
      } else {
        dx = range(rng, -0.58, 0.58) * anchor.width;
        dy = range(rng, 0.12, 0.42) * fontSize;
      }
      const baseScale = type === 'fern' ? range(rng, 0.75, 1.15) : range(rng, 0.55, 1.05);
      entities.push({
        id: `bloom-${anchor.index}-${i}`,
        type,
        characterIndex: anchor.index,
        x: anchor.x + dx,
        y: anchor.y + dy,
        scale: (fontSize / 190) * baseScale,
        rotation: range(rng, -38, 38),
        layer: rng() < 0.38 ? 'back' : 'front',
        colourIndex: Math.floor(rng() * 5),
        centreIndex: Math.floor(rng() * 3),
        phase: range(rng, 0, Math.PI * 2),
        delay: i * 55 + Math.floor(rng() * 90),
        variant: Math.floor(rng() * 4),
      });
    }
  }

  // Occasional butterflies, deterministic for a given word + seed.
  if (visibleChars.length >= 4) {
    const rng = rngFor(['butterfly', seed, text]);
    const count = rng() < 0.72 ? 1 : 2;
    for (let i = 0; i < count; i += 1) {
      const anchor = visibleChars[Math.floor(rng() * visibleChars.length)];
      entities.push({
        id: `butterfly-${i}`,
        type: 'butterfly',
        characterIndex: anchor.index,
        x: anchor.x + range(rng, -90, 90),
        y: anchor.y - fontSize * range(rng, 0.72, 1.05),
        scale: (fontSize / 190) * range(rng, 0.7, 0.95),
        rotation: range(rng, -18, 18),
        layer: 'front',
        colourIndex: Math.floor(rng() * 5),
        centreIndex: 0,
        phase: range(rng, 0, Math.PI * 2),
        delay: 350 + i * 180,
        variant: Math.floor(rng() * 3),
      });
    }
  }

  const vines: VineConnection[] = [];
  for (let i = 0; i < anchors.length - 1; i += 1) {
    const from = anchors[i];
    const to = anchors[i + 1];
    if (!from.char.trim() || !to.char.trim() || from.line !== to.line) continue;
    const rng = rngFor(['vine', seed, from.index, to.index]);
    const startY = from.y - fontSize * range(rng, 0.08, 0.3);
    const endY = to.y - fontSize * range(rng, 0.08, 0.3);
    const midX = (from.x + to.x) / 2;
    const sag = fontSize * range(rng, -0.22, 0.18);
    const midY = (startY + endY) / 2 + sag;
    const leafPoints = [0.28, 0.55, 0.8].map((t) => {
      const x = (1 - t) * (1 - t) * from.x + 2 * (1 - t) * t * midX + t * t * to.x;
      const y = (1 - t) * (1 - t) * startY + 2 * (1 - t) * t * midY + t * t * endY;
      return { x, y, rotation: range(rng, -70, 70), scale: (fontSize / 220) * range(rng, 0.45, 0.75) };
    });
    vines.push({
      id: `vine-${from.index}-${to.index}`,
      fromIndex: from.index,
      toIndex: to.index,
      path: `M ${from.x.toFixed(1)} ${startY.toFixed(1)} Q ${midX.toFixed(1)} ${midY.toFixed(1)} ${to.x.toFixed(1)} ${endY.toFixed(1)}`,
      leafPoints,
    });
  }

  // Hard cap protects low-end devices on long phrases.
  return { text, seed, fontSize, anchors, entities: entities.slice(0, 260), vines, lines };
}
