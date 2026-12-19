import {
  KETCHER_SAVED_OPTIONS_KEY,
  normalizeSettingsForCore,
  type Ketcher,
} from 'ketcher-core';

export const OPEN_SOURCE_FONT_STACK = "Arimo, 'Liberation Sans', sans-serif";

/**
 * ACS-style publication proportions combined with an open-source sans-serif
 * font stack (Arimo / Liberation Sans) so SVG exports avoid proprietary font
 * dependencies while leaving Ketcher's Settings dialog fully editable.
 */
export const SVGUEST_ACS_DEFAULTS = {
  atomColoring: false,
  font: `30px ${OPEN_SOURCE_FONT_STACK}`,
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
} as const;

const DEFAULTS_APPLIED_KEY = 'svguest_ketcher_acs_seeded_v1';

/**
 * Seed ACS publication defaults into localStorage BEFORE Ketcher mounts if the
 * user has not yet saved custom preferences, so Ketcher's Settings dialog
 * reflects these defaults immediately and remains fully user-editable.
 */
export function seedInitialAcsSettingsInStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const alreadySeeded = window.localStorage.getItem(DEFAULTS_APPLIED_KEY);
    const existingRaw = window.localStorage.getItem(KETCHER_SAVED_OPTIONS_KEY);
    if (alreadySeeded || existingRaw) return;
    window.localStorage.setItem(
      KETCHER_SAVED_OPTIONS_KEY,
      JSON.stringify(SVGUEST_ACS_DEFAULTS),
    );
    window.localStorage.setItem(DEFAULTS_APPLIED_KEY, '1');
  } catch {
    // Sandboxed iframes without allow-same-origin may restrict localStorage.
  }
}

/**
 * Apply ACS-style defaults and open-source font stack to the live Ketcher
 * instance on `onInit` (covers sandboxed contexts where localStorage is
 * unavailable or blocked).
 */
export async function applyAcsDefaultsOnInit(ketcher: Ketcher): Promise<void> {
  try {
    let hasUserCustomSettings = false;
    try {
      const existingRaw = window.localStorage?.getItem(
        KETCHER_SAVED_OPTIONS_KEY,
      );
      if (existingRaw) {
        const parsed = JSON.parse(existingRaw) as Record<string, unknown>;
        if (
          typeof parsed.font === 'string' &&
          parsed.font !== SVGUEST_ACS_DEFAULTS.font
        ) {
          hasUserCustomSettings = true;
        }
      }
    } catch {
      // Ignore storage access restrictions
    }

    if (hasUserCustomSettings) return;

    const coreSettings = normalizeSettingsForCore(
      SVGUEST_ACS_DEFAULTS as unknown as Record<string, unknown>,
    );

    if (ketcher.settingsService) {
      await ketcher.settingsService.updateSettings(coreSettings);
    }

    const editor = ketcher.editor as unknown as {
      options?: (opts?: Record<string, unknown>) => Record<string, unknown>;
      setOptions?: (opts: string) => void;
    };

    if (typeof editor?.setOptions === 'function') {
      editor.setOptions(JSON.stringify(SVGUEST_ACS_DEFAULTS));
    } else if (typeof editor?.options === 'function') {
      editor.options({
        ...SVGUEST_ACS_DEFAULTS,
        ...coreSettings,
      });
    }
  } catch (err) {
    console.warn('[svguest_ketcher] Could not apply ACS defaults:', err);
  }
}
