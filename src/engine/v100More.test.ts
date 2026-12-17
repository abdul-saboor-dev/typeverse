import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Anti-slop hard gate: no em dash in copy. En dash as punctuation is
// banned too. Escaped forms count, so a manifest name cannot smuggle
// one past a plain text scan.
const BANNED = [
  '\u2014', '\u2013', '\\u2014', '\\u2013',
  '&#8212;', '&#8211;', '&mdash;', '&ndash;',
];

const root = new URL('../../', import.meta.url).pathname;
const TEXT = /\.(html|md|json|webmanifest|xml|txt|ts|tsx|css|js)$/;

function filesIn(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesIn(path) : [path];
  });
}

describe('v100 anti-slop: no em dash in shipped copy', () => {
  it('title, meta, manifest, README and UI strings are clean', () => {
    const targets = [
      join(root, 'index.html'),
      join(root, 'README.md'),
      ...filesIn(join(root, 'public')).filter((p) => TEXT.test(p)),
      // UI strings and code comments. Test files may hold the
      // character as font-coverage data, never as copy.
      ...filesIn(join(root, 'src')).filter(
        (p) => TEXT.test(p) && !/\.test\.tsx?$/.test(p),
      ),
    ];
    const offenders = targets.flatMap((path) => {
      const text = readFileSync(path, 'utf8');
      return BANNED.filter((dash) => text.includes(dash))
        .map((dash) => `${path.slice(root.length)} contains ${JSON.stringify(dash)}`);
    });
    expect(offenders).toEqual([]);
  });

  it('title uses a colon, not a dash', () => {
    const html = readFileSync(join(root, 'index.html'), 'utf8');
    expect(html).toContain(
      '<title>Typeverse Hazel: Living Typography. Type. Watch Worlds Grow.</title>',
    );
  });

  it('bumps the service worker cache to v100', () => {
    expect(readFileSync(join(root, 'public/sw.js'), 'utf8'))
      .toContain("const CACHE = 'typeverse-v103'");
  });
});
