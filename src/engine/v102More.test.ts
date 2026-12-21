import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url));
const text = (path: string) => read(path).toString('utf8');
const pngSize = (path: string): [number, number] => {
  const bytes = read(path);
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
};

describe('v102 favicon', () => {
  it('ships the approved transparent half Bloom half Cosmic set', () => {
    expect(pngSize('public/icons/favicon-16x16.png')).toEqual([16, 16]);
    expect(pngSize('public/icons/favicon-32x32.png')).toEqual([32, 32]);
    expect(pngSize('public/icons/apple-touch-icon.png')).toEqual([180, 180]);
    expect(pngSize('public/icons/android-chrome-192x192.png')).toEqual([192, 192]);
    expect(pngSize('public/icons/android-chrome-512x512.png')).toEqual([512, 512]);
    expect(pngSize('public/icons/maskable-512.png')).toEqual([512, 512]);
    expect(read('public/favicon.ico').readUInt16LE(4)).toBe(3);
    const svg = text('public/favicon.svg');
    expect(svg).toContain('aria-label="Typeverse"');
    expect(svg).not.toContain('<text');
    expect(svg).not.toContain('width="512" height="512"');
    expect(svg).toContain('Transparent ground');
  });

  it('links icons in html, manifest and service worker v102', () => {
    const html = text('index.html');
    for (const href of ['/favicon.svg', '/favicon.ico', '/icons/favicon-32x32.png', '/icons/favicon-16x16.png', '/icons/apple-touch-icon.png']) {
      expect(html).toContain(`href="${href}"`);
    }
    const manifest = JSON.parse(text('public/manifest.webmanifest'));
    const srcs = manifest.icons.map((icon: { src: string }) => icon.src);
    expect(srcs).toContain('/icons/android-chrome-512x512.png');
    expect(srcs).toContain('/icons/maskable-512.png');
    const worker = text('public/sw.js');
    expect(worker).toContain("const CACHE = 'typeverse-v127'");
    expect(worker).toContain("'/favicon.ico'");
  });
});
