import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { typeFit } from './scene';
import { INTRO_TIMING, preloaderDuration } from './preloader';
import { qualityAfterFrames } from './quality';
const text=(p:string)=>readFileSync(p,'utf8');
describe('v66 banger',()=>{
 it('trailing X stays in frame',()=>{const fit=typeFit('ABCDEFGHIJX',2100,1440,900);expect(2100*fit.scale*fit.condense).toBeLessThanOrEqual(1440*0.8);});
 it('intro is calm and shorter',()=>{expect(preloaderDuration(INTRO_TIMING)).toBeLessThan(4000);});
 it('30hz is not punished',()=>{expect(qualityAfterFrames('high',Array(60).fill(33))).toBe('high');});
 it('preview clocks pause while exporting and backdrop is memoised',()=>{expect(text('src/components/Poster.tsx')).toContain('settledPreview || exporting');expect(text('src/components/ExportPanel.tsx')).toContain('previewPaused || exporting');expect(text('src/components/Poster.tsx')).not.toContain('backdropFrame={{');});
 it('routine toasts stay off artwork',()=>{expect(text('src/App.tsx')).toContain('sr-only-toast');});
});
