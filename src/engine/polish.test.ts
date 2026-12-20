import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url));
const text = (path: string) => read(path).toString('utf8');

function pngSize(path: string): [number, number] {
  const bytes = read(path);
  expect(bytes.subarray(0, 8)).toEqual(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  );
  return [bytes.readUInt32BE(16), bytes.readUInt32BE(20)];
}

describe('v43 polish shell', () => {
  it('ships a complete icon set and social image', () => {
    expect(pngSize('public/icons/favicon-16.png')).toEqual([16, 16]);
    expect(pngSize('public/icons/favicon-32.png')).toEqual([32, 32]);
    expect(pngSize('public/icons/apple-touch-icon.png')).toEqual([180, 180]);
    expect(pngSize('public/icons/icon-192.png')).toEqual([192, 192]);
    expect(pngSize('public/icons/icon-512.png')).toEqual([512, 512]);
    expect(pngSize('public/icons/icon-maskable-512.png')).toEqual([512, 512]);
    expect(pngSize('public/og-image.png')).toEqual([1200, 630]);

    const ico = read('public/favicon.ico');
    expect(ico.readUInt16LE(0)).toBe(0);
    expect(ico.readUInt16LE(2)).toBe(1);
    expect(ico.readUInt16LE(4)).toBe(3);
    expect(text('public/favicon.svg')).toContain('aria-label="Typeverse"');
  });

  it('declares an installable manifest with world shortcuts', () => {
    const manifest = JSON.parse(text('public/manifest.webmanifest'));
    expect(manifest.name).toContain('Typeverse');
    expect(manifest.short_name).toBe('Typeverse');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(manifest.scope).toBe('/');
    expect(manifest.icons.map((icon: { purpose: string }) => icon.purpose))
      .toEqual(['any', 'any', 'any', 'any', 'maskable']);
    expect(manifest.shortcuts.map((shortcut: { url: string }) => shortcut.url))
      .toEqual(['/bloom', '/cosmic', '/autumn', '/poster']);
  });

  it('carries canonical, social, security and fallback metadata', () => {
    const html = text('index.html');
    expect(html).toContain('rel="canonical" href="https://typeverse-hazel.vercel.app/"');
    expect(html).toContain('property="og:image" content="https://typeverse-hazel.vercel.app/og-image.png"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('rel="manifest" href="/manifest.webmanifest"');
    expect(html).toContain('rel="apple-touch-icon"');
    expect(html).toContain('Content-Security-Policy');
    expect(html).not.toContain('boot-fallback');
    expect(html).toContain('<noscript>');
    expect(text('public/robots.txt')).toContain(
      'Sitemap: https://typeverse-hazel.vercel.app/sitemap.xml',
    );
    expect(text('public/sitemap.xml')).toContain(
      '<loc>https://typeverse-hazel.vercel.app/</loc>',
    );
  });

  it('keeps offline caching network-first for navigations', () => {
    const worker = text('public/sw.js');
    expect(worker).toContain("const CACHE = 'typeverse-v115'");
    expect(worker).toContain('playfair-500-ext.woff2');
    expect(worker).toContain("request.mode === 'navigate'");
    expect(worker).toContain('ignoreSearch: true');
    expect(worker).toContain("url.origin !== self.location.origin");
    expect(text('src/main.tsx')).toContain("navigator.serviceWorker.register('/sw.js'");
    expect(text('src/main.tsx')).toContain('class ErrorBoundary');
  });

  it('exposes help, shortcuts and native share without stealing typing', () => {
    const app = text('src/App.tsx');
    expect(app).toContain('aria-haspopup="dialog"');
    expect(app).toContain('aria-keyshortcuts="Control+/ Meta+/"');
    expect(app).toContain("event.altKey && !event.ctrlKey && !event.metaKey");
    expect(app).toContain("window.matchMedia('(pointer: coarse)').matches");
    expect(app).toContain('navigator.share({');
    expect(app).toContain("error.name === 'AbortError'");
    expect(app).toContain('<h1 className="sr-only">');
  });
});
