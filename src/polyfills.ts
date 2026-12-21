import { Buffer } from 'buffer';
import process from 'process';
import { EventEmitter } from 'events';

const g = globalThis as Record<string, unknown>;

if (!g.global) {
  g.global = globalThis;
}
if (!g.Buffer) {
  g.Buffer = Buffer;
}
if (!g.process) {
  g.process = process;
} else {
  const existing = g.process as Record<string, unknown>;
  if (!existing.env) {
    existing.env = {};
  }
  if (typeof existing.nextTick !== 'function') {
    existing.nextTick = process.nextTick;
  }
}

// Ensure Node `events` polyfill is retained in the bundle for Ketcher 3.18+
void EventEmitter;

// Seed ACS-style publication proportions and open-source font stack before
// `ketcher-react` evaluates `readSettings()` at module initialization time.
try {
  const KETCHER_OPTS_KEY = 'ketcher-opts';
  const SEEDED_V1_KEY = 'svguest_ketcher_acs_seeded_v1';
  const SEEDED_V2_KEY = 'svguest_ketcher_acs_seeded_v2';
  const DEFAULT_FONT = "30px Arimo, 'Liberation Sans', sans-serif";
  if (
    typeof window !== 'undefined' &&
    window.localStorage &&
    !window.localStorage.getItem(SEEDED_V2_KEY)
  ) {
    const existingRaw = window.localStorage.getItem(KETCHER_OPTS_KEY);
    if (!existingRaw) {
      window.localStorage.setItem(
        KETCHER_OPTS_KEY,
        JSON.stringify({
          atomColoring: false,
          font: DEFAULT_FONT,
          fontsz: 8,
          fontszUnit: 'pt',
          fontszsub: 6,
          fontszsubUnit: 'pt',
          reactionComponentMarginSize: 1.6,
          reactionComponentMarginSizeUnit: 'pt',
          imageResolution: 600,
          bondLength: 14.4,
          bondLengthUnit: 'pt',
          bondSpacing: 18,
          bondThickness: 0.6,
          bondThicknessUnit: 'pt',
          stereoBondWidth: 2,
          stereoBondWidthUnit: 'pt',
          hashSpacing: 2.5,
          hashSpacingUnit: 'pt',
          showStereoFlags: false,
          stereoLabelStyle: 'off',
        }),
      );
      window.localStorage.setItem(SEEDED_V1_KEY, '1');
      window.localStorage.setItem(SEEDED_V2_KEY, '1');
    } else {
      if (window.localStorage.getItem(SEEDED_V1_KEY)) {
        const parsed = JSON.parse(existingRaw) as Record<string, unknown>;
        if (parsed && typeof parsed === 'object' && parsed.font === DEFAULT_FONT) {
          let changed = false;
          if (parsed.fontsz === 10 && parsed.fontszUnit === 'pt') {
            parsed.fontsz = 8;
            changed = true;
          }
          if (parsed.fontszsub === 10 && parsed.fontszsubUnit === 'pt') {
            parsed.fontszsub = 6;
            changed = true;
          }
          if (parsed.showStereoFlags === undefined || parsed.showStereoFlags === true) {
            parsed.showStereoFlags = false;
            changed = true;
          }
          if (
            parsed.stereoLabelStyle === undefined ||
            parsed.stereoLabelStyle === 'IUPAC' ||
            parsed.stereoLabelStyle === 'Iupac'
          ) {
            parsed.stereoLabelStyle = 'off';
            changed = true;
          }
          if (changed) {
            window.localStorage.setItem(KETCHER_OPTS_KEY, JSON.stringify(parsed));
          }
        }
      }
      window.localStorage.setItem(SEEDED_V2_KEY, '1');
    }
  }
} catch {
  // Ignore storage restrictions in opaque sandboxed contexts
}

