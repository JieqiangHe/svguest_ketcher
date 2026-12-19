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
  const SEEDED_KEY = 'svguest_ketcher_acs_seeded_v1';
  if (
    typeof window !== 'undefined' &&
    window.localStorage &&
    !window.localStorage.getItem(SEEDED_KEY) &&
    !window.localStorage.getItem(KETCHER_OPTS_KEY)
  ) {
    window.localStorage.setItem(
      KETCHER_OPTS_KEY,
      JSON.stringify({
        atomColoring: false,
        font: "30px Arimo, 'Liberation Sans', sans-serif",
        fontsz: 10,
        fontszUnit: 'pt',
        fontszsub: 10,
        fontszsubUnit: 'pt',
        reactionComponentMarginSize: 1.6,
        reactionComponentMarginSizeUnit: 'pt',
        imageResolution: '600',
        bondLength: 14.4,
        bondLengthUnit: 'pt',
        bondSpacing: 18,
        bondThickness: 0.6,
        bondThicknessUnit: 'pt',
        stereoBondWidth: 2,
        stereoBondWidthUnit: 'pt',
        hashSpacing: 2.5,
        hashSpacingUnit: 'pt',
      }),
    );
    window.localStorage.setItem(SEEDED_KEY, '1');
  }
} catch {
  // Ignore storage restrictions in opaque sandboxed contexts
}

