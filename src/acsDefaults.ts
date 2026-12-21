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
} as const;

const DEFAULTS_APPLIED_V1_KEY = 'svguest_ketcher_acs_seeded_v1';
const DEFAULTS_APPLIED_V2_KEY = 'svguest_ketcher_acs_seeded_v2';

/**
 * Seed ACS publication defaults into localStorage BEFORE Ketcher mounts if the
 * user has not yet saved custom preferences, and smoothly migrate v1-seeded
 * defaults (fontsz 10 -> 8 pt, fontszsub 10 -> 6 pt, stereo flags/labels off)
 * without touching user-customized fonts or settings.
 */
export function seedInitialAcsSettingsInStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (window.localStorage.getItem(DEFAULTS_APPLIED_V2_KEY)) return;

    const existingRaw = window.localStorage.getItem(KETCHER_SAVED_OPTIONS_KEY);
    if (!existingRaw) {
      window.localStorage.setItem(
        KETCHER_SAVED_OPTIONS_KEY,
        JSON.stringify(SVGUEST_ACS_DEFAULTS),
      );
      window.localStorage.setItem(DEFAULTS_APPLIED_V1_KEY, '1');
      window.localStorage.setItem(DEFAULTS_APPLIED_V2_KEY, '1');
      return;
    }

    // Upgrade previously seeded v1 defaults while preserving user edits.
    if (window.localStorage.getItem(DEFAULTS_APPLIED_V1_KEY)) {
      const parsed = JSON.parse(existingRaw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && parsed.font === SVGUEST_ACS_DEFAULTS.font) {
        let changed = false;
        if (parsed.fontsz === 10 && parsed.fontszUnit === 'pt') {
          parsed.fontsz = SVGUEST_ACS_DEFAULTS.fontsz;
          changed = true;
        }
        if (parsed.fontszsub === 10 && parsed.fontszsubUnit === 'pt') {
          parsed.fontszsub = SVGUEST_ACS_DEFAULTS.fontszsub;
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
          window.localStorage.setItem(
            KETCHER_SAVED_OPTIONS_KEY,
            JSON.stringify(parsed),
          );
        }
      }
    }
    window.localStorage.setItem(DEFAULTS_APPLIED_V2_KEY, '1');
  } catch {
    // Sandboxed iframes without allow-same-origin may restrict localStorage.
  }
}

/**
 * Apply ACS-style defaults and open-source font stack to the live Ketcher
 * instance on `onInit` when storage was unavailable or not yet v2-seeded.
 */
export async function applyAcsDefaultsOnInit(ketcher: Ketcher): Promise<void> {
  try {
    let storageSeededV2 = false;
    let hasUserCustomSettings = false;
    try {
      storageSeededV2 = Boolean(
        window.localStorage?.getItem(DEFAULTS_APPLIED_V2_KEY),
      );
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

    // If localStorage already seeded v2 before SettingsService.init(), check
    // whether SettingsService already picked it up so we don't clobber user tweaks.
    if (storageSeededV2 && ketcher.settingsService) {
      const live = ketcher.settingsService.getSettings() as unknown as Record<
        string,
        unknown
      >;
      if (
        typeof live?.font === 'string' &&
        live.font.includes('Arimo')
      ) {
        return;
      }
    }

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

    if (typeof editor?.options === 'function') {
      editor.options({
        ...SVGUEST_ACS_DEFAULTS,
        ...coreSettings,
      });
    } else if (typeof editor?.setOptions === 'function') {
      editor.setOptions(JSON.stringify(SVGUEST_ACS_DEFAULTS));
    }
  } catch (err) {
    console.warn('[svguest_ketcher] Could not apply ACS defaults:', err);
  }
}
