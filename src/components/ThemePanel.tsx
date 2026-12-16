import { useEffect, useRef, useState } from 'react';
import {
  BLOOM_CONTROL_SPECS, COSMIC_CONTROL_SPECS, controlValueLabel,
  isDefaultBloomControls, isDefaultCosmicControls,
  type BloomControls, type CosmicControls, type ThemeControls,
} from '../engine/themeControls';
import type { WorldId } from '../engine/world';

interface Props {
  world: WorldId;
  controls: ThemeControls;
  variant?: 'stage' | 'poster';
  canRegrow: boolean;
  disabled?: boolean;
  frameIntervalMs?: number;
  onBeginEdit: () => void;
  onEndEdit: () => void;
  onChange: (controls: ThemeControls) => void;
  onReset: () => void;
  onRegrow: () => void;
  onClose?: () => void;
}

/**
 * Contextual world controls. Bloom and Cosmic each expose only
 * their own features, grouped by job, with live values. Changes
 * are throttled to the device frame budget and flushed on blur,
 * so dragging a slider never rebuilds the scene faster than the
 * phone can paint it.
 */
export function ThemePanel({
  world, controls, variant = 'stage', canRegrow, disabled = false, frameIntervalMs = 16,
  onBeginEdit, onEndEdit, onChange, onReset, onRegrow, onClose,
}: Props) {
  const [draft, setDraft] = useState<ThemeControls>(controls);
  const pendingRef = useRef<ThemeControls | null>(null);
  const timerRef = useRef(0);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const draftRef = useRef(draft);
  const previousControlsRef = useRef(controls);
  const lastEmittedRef = useRef<ThemeControls | null>(null);
  const onChangeRef = useRef(onChange);
  draftRef.current = draft;
  onChangeRef.current = onChange;
  const isBloom = world === 'bloom';
  const title = isBloom ? 'Bloom controls' : 'Cosmic controls';
  const subtitle = isBloom
    ? 'Shape the garden, then tune its life.'
    : 'Shape the system, then tune the sky.';

  useEffect(() => {
    const previous = previousControlsRef.current;
    previousControlsRef.current = controls;
    // Our own throttled commit echoes back as a prop while the
    // thumb may already be farther along. Never roll the draft
    // back to that echo; external reset and undo still sync.
    const ownEcho = JSON.stringify(controls) === JSON.stringify(lastEmittedRef.current);
    if (!ownEcho && !pendingRef.current) setDraft(controls);
    else if (!ownEcho && JSON.stringify(draftRef.current) === JSON.stringify(previous)) {
      setDraft(controls);
    }
  }, [controls, world]);
  useEffect(() => {
    if (variant === 'stage') closeRef.current?.focus({ preventScroll: true });
  }, [variant, world]);

  const flush = () => {
    window.clearTimeout(timerRef.current);
    timerRef.current = 0;
    if (pendingRef.current) {
      lastEmittedRef.current = pendingRef.current;
      onChangeRef.current(pendingRef.current);
    }
    pendingRef.current = null;
  };

  useEffect(() => () => {
    window.clearTimeout(timerRef.current);
    if (pendingRef.current) onChangeRef.current(pendingRef.current);
  }, []);

  const commitSoon = (next: ThemeControls) => {
    setDraft(next);
    pendingRef.current = next;
    if (!timerRef.current) {
      timerRef.current = window.setTimeout(flush, Math.max(16, frameIntervalMs));
    }
  };

  const setBloom = <K extends keyof BloomControls>(key: K, value: BloomControls[K]) => {
    onBeginEdit();
    commitSoon({ ...draft, bloom: { ...draft.bloom, [key]: value } });
  };
  const setCosmic = <K extends keyof CosmicControls>(key: K, value: CosmicControls[K]) => {
    onBeginEdit();
    commitSoon({ ...draft, cosmic: { ...draft.cosmic, [key]: value } });
  };

  const groups = isBloom
    ? [...new Set(BLOOM_CONTROL_SPECS.map((spec) => spec.group))]
    : [...new Set(COSMIC_CONTROL_SPECS.map((spec) => spec.group))];
  const isDefault = isBloom
    ? isDefaultBloomControls(draft.bloom)
    : isDefaultCosmicControls(draft.cosmic);

  const slider = (
    key: string,
    label: string,
    help: string,
    min: number,
    max: number,
    step: number,
    value: number,
    apply: (next: number) => void,
  ) => {
    const fill = ((value - min) / (max - min)) * 100;
    const id = `${variant}-${world}-${key}`;
    return (
      <div className="theme-control" key={key}>
        <div className="theme-control-head">
          <label htmlFor={id}>{label}</label>
          <output htmlFor={id} aria-label={`${label} value`}>{controlValueLabel(value, key)}</output>
        </div>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={label}
          aria-describedby={`${id}-help`}
          aria-valuetext={controlValueLabel(value, key)}
          style={{ '--slider-fill': `${fill}%` } as React.CSSProperties}
          onFocus={onBeginEdit}
          onPointerDown={onBeginEdit}
          onChange={(event) => apply(Number(event.target.value))}
          onPointerUp={flush}
          onBlur={flush}
        />
        <p id={`${id}-help`}>{help}</p>
      </div>
    );
  };

  return (
    <section
      className={`theme-panel theme-panel-${variant} theme-panel-${world}`}
      aria-label={title}
      onBlur={(event) => {
        flush();
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onEndEdit();
      }}
    >
      <div className="theme-panel-head">
        <div>
          <p className="theme-panel-kicker">{isBloom ? 'garden features' : 'system features'}</p>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        {onClose && (
          <button
            ref={closeRef}
            type="button"
            className="theme-panel-close"
            aria-label={`Close ${title.toLowerCase()}`}
            title={`Close ${title.toLowerCase()} (Esc)`}
            onClick={() => { flush(); onEndEdit(); onClose(); }}
          >
            ×
          </button>
        )}
      </div>

      <div className="theme-panel-scroll">
        {groups.map((group) => (
          <fieldset className="theme-control-group" key={group}>
            <legend>{group}</legend>
            {isBloom
              ? BLOOM_CONTROL_SPECS.filter((spec) => spec.group === group).map((spec) => slider(
                spec.key, spec.label, spec.help, spec.min, spec.max, spec.step,
                draft.bloom[spec.key], (next) => setBloom(spec.key, next),
              ))
              : COSMIC_CONTROL_SPECS.filter((spec) => spec.group === group).map((spec) => slider(
                spec.key, spec.label, spec.help, spec.min, spec.max, spec.step,
                draft.cosmic[spec.key], (next) => setCosmic(spec.key, next),
              ))}
            {isBloom && group === 'Life' && (
              <div className="theme-toggle-row">
                <div>
                  <strong>Butterflies</strong>
                  <p>Lonely perch, edge flights and pair play</p>
                </div>
                <button
                  type="button"
                  className={draft.bloom.butterfly ? 'theme-switch selected' : 'theme-switch'}
                  disabled={disabled}
                  aria-pressed={draft.bloom.butterfly}
                  aria-label={`Butterflies ${draft.bloom.butterfly ? 'on' : 'off'}`}
                  title={draft.bloom.butterfly ? 'Turn butterflies off' : 'Turn butterflies on'}
                  onClick={() => setBloom('butterfly', !draft.bloom.butterfly)}
                >
                  <span aria-hidden="true" />
                  {draft.bloom.butterfly ? 'on' : 'off'}
                </button>
              </div>
            )}
          </fieldset>
        ))}
      </div>

      <div className="theme-panel-actions">
        <button
          type="button"
          className="pill"
          disabled={disabled || isDefault}
          title={isDefault ? `${title} are already at defaults` : `Reset ${title.toLowerCase()} to defaults`}
          onClick={() => { flush(); onReset(); }}
        >
          reset defaults
        </button>
        <button
          type="button"
          className="pill pill-primary"
          disabled={disabled}
          aria-disabled={!canRegrow}
          title={canRegrow
            ? `Grow the same words in a new ${isBloom ? 'garden' : 'system'} arrangement`
            : 'Add a word first, then regrow it'}
          onClick={() => { flush(); onRegrow(); }}
        >
          {isBloom ? 'regrow garden' : 'regrow system'}
        </button>
      </div>
      <p className="theme-panel-note">
        Saved in share links. Undo restores the previous settings.
      </p>
    </section>
  );
}
