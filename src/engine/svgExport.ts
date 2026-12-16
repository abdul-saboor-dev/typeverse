/** Standalone SVG exports carry their own title and description,
 * so the file still says what it is outside Typeverse. */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function withSvgMetadata(
  markup: string,
  title: string,
  description: string,
): string {
  const insertAt = markup.indexOf('>') + 1;
  if (insertAt <= 0) return markup;
  const metadata = `<title>${escapeXml(title)}</title>`
    + `<desc>${escapeXml(description)}</desc>`;
  return markup.slice(0, insertAt) + metadata + markup.slice(insertAt);
}

/** Rasterise at the target size. Some browsers decode an SVG
 * image at its intrinsic width and height, then upscale it
 * onto the export canvas, softening a supposedly 2x still. */
export function resizeSvgMarkup(
  markup: string,
  width: number,
  height: number,
): string {
  return markup.replace(
    /<svg([^>]*?)\swidth="[^"]*"\sheight="[^"]*"/,
    `<svg$1 width="${Math.round(width)}" height="${Math.round(height)}"`,
  );
}

/** Classes are stripped from exported artwork, so inline
 * animation and transition declarations are dead weight on
 * hundreds of nodes. Transforms and opacity stay: they are
 * the settled artwork. */
export function stripDeadSvgStyles(root: ParentNode): void {
  root.querySelectorAll<HTMLElement>('[style]').forEach((node) => {
    const style = node.style;
    for (const property of [...style]) {
      if (property.startsWith('animation') || property.startsWith('transition')) {
        style.removeProperty(property);
      }
    }
    if (!style.cssText) node.removeAttribute('style');
  });
}
