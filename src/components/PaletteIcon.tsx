import { useId } from 'react';
import type { BackgroundTheme } from '../themes/backgrounds';
import type { WorldId } from '../engine/world';

/** Mini scene preview for a palette: gradient sky, horizon,
 * sun glow and the world motif, a rose in Bloom and a ringed
 * planet in Cosmic, all tinted from the palette roles. */
export function PaletteIcon({ option, world, className }: {
  option: BackgroundTheme;
  world: WorldId;
  className: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const sky = `palette-sky-${uid}`;
  const glow = `palette-glow-${uid}`;
  const clip = `palette-clip-${uid}`;
  return (
    <span className={`${className} palette-icon`} aria-hidden="true">
      <svg viewBox="0 0 40 40" focusable="false">
        <defs>
          <linearGradient id={sky} x1="0" y1="0" x2="0.7" y2="1">
            <stop offset="0" stopColor={option.page} />
            <stop offset="0.58" stopColor={option.vine} stopOpacity="0.55" />
            <stop offset="1" stopColor={option.leaf} />
          </linearGradient>
          <radialGradient id={glow} cx="0.72" cy="0.24" r="0.55">
            <stop offset="0" stopColor={option.contour} stopOpacity="0.95" />
            <stop offset="1" stopColor={option.contour} stopOpacity="0" />
          </radialGradient>
          <clipPath id={clip}><circle cx="20" cy="20" r="19" /></clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          <rect width="40" height="40" fill={`url(#${sky})`} />
          <rect width="40" height="40" fill={`url(#${glow})`} />
          <path d="M0 31 Q10 26 20 30 T40 29 V40 H0 Z" fill={option.leaf} opacity="0.72" />
          <path d="M0 34 Q12 30 24 33 T40 33 V40 H0 Z" fill={option.page} opacity="0.42" />
          {world === 'cosmic' ? (
            <g>
              <circle cx="8" cy="9" r="1.3" fill={option.contour} />
              <circle cx="31" cy="7" r="1" fill={option.contour} opacity="0.85" />
              <circle cx="35" cy="16" r="0.8" fill={option.contour} opacity="0.7" />
              <ellipse cx="20" cy="21" rx="15" ry="4.6" fill="none" stroke={option.vine} strokeWidth="2.2" transform="rotate(-14 20 21)" />
              <circle cx="20" cy="20" r="9.5" fill={option.flower} />
              <path d="M11.5 17 Q20 13.5 28.5 17" fill="none" stroke={option.contour} strokeWidth="2" strokeLinecap="round" opacity="0.85" />
              <path d="M11 22 Q20 25.5 29 22" fill="none" stroke={option.flowerDeep} strokeWidth="2.4" strokeLinecap="round" opacity="0.8" />
              <ellipse cx="20" cy="21" rx="15" ry="4.6" fill="none" stroke={option.contour} strokeWidth="1.1" strokeDasharray="47 47" strokeDashoffset="-24" transform="rotate(-14 20 21)" />
              <circle cx="16.5" cy="16" r="2.4" fill={option.contour} opacity="0.55" />
            </g>
          ) : (
            <g>
              <path d="M20 27 Q19 33 15 37" fill="none" stroke={option.vine} strokeWidth="2.2" strokeLinecap="round" />
              <path d="M19 31 Q11 29 8 34 Q14 37 19 31 Z" fill={option.leaf} />
              <path d="M20 29 Q27 25 31 29 Q26 34 20 29 Z" fill={option.vine} />
              {[0, 72, 144, 216, 288].map((angle) => (
                <circle
                  key={angle}
                  cx={20 + 6.4 * Math.cos((angle * Math.PI) / 180)}
                  cy={19 + 6.4 * Math.sin((angle * Math.PI) / 180)}
                  r="6.2"
                  fill={option.flower}
                />
              ))}
              <circle cx="20" cy="19" r="6.8" fill={option.flowerDeep} />
              <path d="M16 17 Q20 13.5 24 17 Q23 22 19 22 Q15.5 21 16 17 Z" fill="none" stroke={option.contour} strokeWidth="1.6" strokeLinecap="round" />
              <circle cx="9" cy="10" r="1.2" fill={option.contour} opacity="0.8" />
              <circle cx="32" cy="9" r="1" fill={option.contour} opacity="0.65" />
            </g>
          )}
        </g>
        <circle cx="20" cy="20" r="19" fill="none" stroke="rgba(0,0,0,0.38)" strokeWidth="1.4" />
      </svg>
      <span className="palette-label">{option.label}</span>
    </span>
  );
}
