const VISITOR_WORDS = new Set([
  'bloom', 'cosmic', 'autumn', 'typeverse', 'devjunex',
  'butterfly', 'spaceship', 'station', 'pluto', 'squirrel',
]);

/** Typing a visitor word exactly calls the current world's
 * visitor. One trailing full stop or exclamation is allowed.
 * Stage taps have no artwork effect; the visitor button and
 * Alt+V are the summon routes. */
export function isVisitorWord(text: string): boolean {
  return VISITOR_WORDS.has(text.trim().toLowerCase().replace(/[.!]$/, ''));
}
