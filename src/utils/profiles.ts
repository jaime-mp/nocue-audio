import type {
  BatterySample,
  RgbColor,
  RgbPreset,
  RgbSequenceTransition,
  RgbSpeed,
} from '../devices/types';
import type { Locale } from '../i18n/translations';

export const DEFAULT_CUSTOM_SEQUENCE: readonly RgbColor[] = [
  { r: 0, g: 229, b: 255 },   // Ice Cyan
  { r: 168, g: 85, b: 247 },  // Violet
  { r: 245, g: 224, b: 39 },  // Corsair Yellow
];

export interface HeadsetProfile {
  id: string;
  name: string;
  builtIn?: boolean;
  operatingMode?: 'hardware' | 'software';
  rgbPreset: RgbPreset;
  logoColor: RgbColor;
  secondaryColor?: RgbColor;
  customColors?: RgbColor[];
  customTransition?: RgbSequenceTransition;
  speed?: RgbSpeed;
  micColor: RgbColor;
  micLedEnabled: boolean;
  brightness: number;
  sleepMinutes: number;
}

export interface PersistedPreferences {
  locale: Locale;
  pollIntervalSec: number;
  notifyEnabled: boolean;
  notifyLowThreshold: number;
  notifyOnFull: boolean;
  autoBatterySaver: boolean;
  hideSwModeWarning: boolean;
  autoApplyProfileId: string | null;
  customProfiles: HeadsetProfile[];
}

const STORAGE_KEY = 'nocue-audio:prefs:v1';
const VALID_PRESETS = new Set<RgbPreset>([
  'static',
  'breathing',
  'spectrum',
  'dual',
  'custom',
  'voice',
  'battery',
  'off',
]);
const VALID_SPEEDS = new Set<RgbSpeed>([0.5, 1, 2]);
const VALID_POLL_INTERVALS = new Set<number>([0, 15, 30, 60]);
export const MAX_CUSTOM_PROFILES = 50;
export const MAX_IMPORT_FILE_BYTES = 256 * 1024;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const SAFE_PROFILE_ID_RE = /^[a-zA-Z0-9_-]{1,64}$/;
// Strip ASCII control characters (C0/DEL) and Unicode BiDi override characters
const UNSAFE_TEXT_CHARS_RE = /[\u0000-\u001F\u007F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Parses JSON while stripping prototype-polluting keys (__proto__, constructor, prototype).
 */
export function safeJsonParse(raw: string): unknown {
  return JSON.parse(raw, (key, value) => (DANGEROUS_KEYS.has(key) ? undefined : value));
}

export const BUILTIN_PROFILES: readonly HeadsetProfile[] = [
  {
    id: 'builtin-gaming',
    name: 'Gaming',
    builtIn: true,
    operatingMode: 'hardware',
    rgbPreset: 'static',
    logoColor: { r: 245, g: 224, b: 39 },
    micColor: { r: 34, g: 197, b: 94 },
    micLedEnabled: true,
    brightness: 100,
    sleepMinutes: 30,
  },
  {
    id: 'builtin-stealth',
    name: 'Stealth',
    builtIn: true,
    operatingMode: 'hardware',
    rgbPreset: 'off',
    logoColor: { r: 0, g: 0, b: 0 },
    micColor: { r: 34, g: 197, b: 94 },
    micLedEnabled: true,
    brightness: 0,
    sleepMinutes: 15,
  },
  {
    id: 'builtin-battery',
    name: 'Max Battery',
    builtIn: true,
    operatingMode: 'software',
    rgbPreset: 'off',
    logoColor: { r: 0, g: 0, b: 0 },
    micColor: { r: 0, g: 0, b: 0 },
    micLedEnabled: false,
    brightness: 0,
    sleepMinutes: 10,
  },
  {
    id: 'builtin-night',
    name: 'Night',
    builtIn: true,
    operatingMode: 'software',
    rgbPreset: 'static',
    logoColor: { r: 249, g: 115, b: 22 },
    micColor: { r: 249, g: 115, b: 22 },
    micLedEnabled: false,
    brightness: 20,
    sleepMinutes: 15,
  },
];

const DEFAULT_PREFS: PersistedPreferences = {
  locale: 'en',
  pollIntervalSec: 30,
  notifyEnabled: false,
  notifyLowThreshold: 20,
  notifyOnFull: true,
  autoBatterySaver: false,
  hideSwModeWarning: false,
  autoApplyProfileId: null,
  customProfiles: [],
};

export function findProfileById(
  id: string | null,
  customProfiles: readonly HeadsetProfile[]
): HeadsetProfile | null {
  if (!id) return null;
  return (
    BUILTIN_PROFILES.find((p) => p.id === id) ??
    customProfiles.find((p) => p.id === id) ??
    null
  );
}

export function profileRequiresSoftwareMode(profile: HeadsetProfile): boolean {
  if (profile.operatingMode === 'hardware') return false;
  if (profile.operatingMode === 'software') return true;
  // Backward compatibility for custom profiles saved before operatingMode was stored
  return (
    profile.rgbPreset === 'off' ||
    profile.brightness === 0 ||
    !profile.micLedEnabled ||
    profile.rgbPreset === 'breathing' ||
    profile.rgbPreset === 'dual' ||
    profile.rgbPreset === 'custom' ||
    profile.rgbPreset === 'voice' ||
    profile.rgbPreset === 'battery' ||
    profile.rgbPreset === 'static'
  );
}

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, Math.round(value)));
}

function sanitizeRgbColor(raw: unknown, fallback: RgbColor): RgbColor {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...fallback };
  const c = raw as Partial<RgbColor>;
  return {
    r: clampInt(c.r, 0, 255, fallback.r),
    g: clampInt(c.g, 0, 255, fallback.g),
    b: clampInt(c.b, 0, 255, fallback.b),
  };
}

export function sanitizeProfile(
  raw: unknown,
  usedIds?: Set<string>
): HeadsetProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const p = raw as Partial<HeadsetProfile>;
  if (typeof p.name !== 'string') return null;
  const name = p.name.replace(UNSAFE_TEXT_CHARS_RE, '').trim().slice(0, 32);
  if (!name) return null;

  const rgbPreset: RgbPreset =
    typeof p.rgbPreset === 'string' && VALID_PRESETS.has(p.rgbPreset as RgbPreset)
      ? (p.rgbPreset as RgbPreset)
      : 'static';

  const trimmedId = typeof p.id === 'string' ? p.id.trim() : '';
  let id =
    trimmedId.length > 0 &&
    SAFE_PROFILE_ID_RE.test(trimmedId) &&
    !trimmedId.startsWith('builtin-') &&
    !DANGEROUS_KEYS.has(trimmedId)
      ? trimmedId
      : `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  if (usedIds) {
    while (usedIds.has(id)) {
      id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    }
    usedIds.add(id);
  }

  const operatingMode =
    p.operatingMode === 'hardware' || p.operatingMode === 'software'
      ? p.operatingMode
      : undefined;

  const speed: RgbSpeed | undefined =
    typeof p.speed === 'number' && VALID_SPEEDS.has(p.speed as RgbSpeed)
      ? (p.speed as RgbSpeed)
      : undefined;

  const customColors =
    Array.isArray(p.customColors) && p.customColors.length >= 2
      ? p.customColors
          .slice(0, 6)
          .map((c) => sanitizeRgbColor(c, { r: 245, g: 224, b: 39 }))
      : undefined;

  const customTransition: RgbSequenceTransition | undefined =
    p.customTransition === 'fade' || p.customTransition === 'step'
      ? p.customTransition
      : undefined;

  return {
    id,
    name,
    builtIn: false,
    operatingMode,
    rgbPreset,
    logoColor: sanitizeRgbColor(p.logoColor, { r: 245, g: 224, b: 39 }),
    secondaryColor: p.secondaryColor
      ? sanitizeRgbColor(p.secondaryColor, { r: 168, g: 85, b: 247 })
      : undefined,
    customColors,
    customTransition,
    speed,
    micColor: sanitizeRgbColor(p.micColor, { r: 34, g: 197, b: 94 }),
    micLedEnabled:
      typeof p.micLedEnabled === 'boolean' ? p.micLedEnabled : rgbPreset !== 'off',
    brightness: clampInt(p.brightness, 0, 100, rgbPreset === 'off' ? 0 : 80),
    sleepMinutes: clampInt(p.sleepMinutes, 0, 90, 15),
  };
}

export function loadPreferences(): PersistedPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw || raw.length > MAX_IMPORT_FILE_BYTES) {
      return { ...DEFAULT_PREFS, customProfiles: [] };
    }
    const parsedRaw = safeJsonParse(raw);
    if (!parsedRaw || typeof parsedRaw !== 'object' || Array.isArray(parsedRaw)) {
      return { ...DEFAULT_PREFS, customProfiles: [] };
    }
    const parsed = parsedRaw as Partial<PersistedPreferences>;

    const locale: Locale =
      parsed.locale === 'es' || parsed.locale === 'en'
        ? parsed.locale
        : DEFAULT_PREFS.locale;

    const pollIntervalSec =
      typeof parsed.pollIntervalSec === 'number' &&
      VALID_POLL_INTERVALS.has(parsed.pollIntervalSec)
        ? parsed.pollIntervalSec
        : DEFAULT_PREFS.pollIntervalSec;

    const notifyLowThreshold = clampInt(
      parsed.notifyLowThreshold,
      10,
      50,
      DEFAULT_PREFS.notifyLowThreshold
    );

    const usedIds = new Set<string>();
    const customProfiles: HeadsetProfile[] = [];
    if (Array.isArray(parsed.customProfiles)) {
      const scanLimit = Math.min(parsed.customProfiles.length, MAX_CUSTOM_PROFILES * 4);
      for (let i = 0; i < scanLimit && customProfiles.length < MAX_CUSTOM_PROFILES; i++) {
        const clean = sanitizeProfile(parsed.customProfiles[i], usedIds);
        if (clean) customProfiles.push(clean);
      }
    }

    const rawAutoId =
      typeof parsed.autoApplyProfileId === 'string' &&
      parsed.autoApplyProfileId.trim().length > 0
        ? parsed.autoApplyProfileId.trim().slice(0, 64)
        : null;
    const autoApplyProfileId = findProfileById(rawAutoId, customProfiles)
      ? rawAutoId
      : null;

    return {
      locale,
      pollIntervalSec,
      notifyEnabled: Boolean(parsed.notifyEnabled),
      notifyLowThreshold,
      notifyOnFull:
        typeof parsed.notifyOnFull === 'boolean'
          ? parsed.notifyOnFull
          : DEFAULT_PREFS.notifyOnFull,
      autoBatterySaver: Boolean(parsed.autoBatterySaver),
      hideSwModeWarning: Boolean(parsed.hideSwModeWarning),
      autoApplyProfileId,
      customProfiles,
    };
  } catch {
    return { ...DEFAULT_PREFS, customProfiles: [] };
  }
}

export function savePreferences(prefs: PersistedPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore private-mode storage quota errors
  }
}

export function hslToRgb(h: number, s = 1, l = 0.52): RgbColor {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;

  if (hue < 60) [r1, g1, b1] = [c, x, 0];
  else if (hue < 120) [r1, g1, b1] = [x, c, 0];
  else if (hue < 180) [r1, g1, b1] = [0, c, x];
  else if (hue < 240) [r1, g1, b1] = [0, x, c];
  else if (hue < 300) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function mixRgb(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const k = Math.max(0, Math.min(1, t));
  return {
    r: Math.round(a.r + (b.r - a.r) * k),
    g: Math.round(a.g + (b.g - a.g) * k),
    b: Math.round(a.b + (b.b - a.b) * k),
  };
}

/**
 * Samples a color along a cyclic keyframe sequence (2..6 stops).
 * `position` is a continuous float in [0, colors.length) wrapping cleanly.
 */
export function sampleSequenceColor(
  colors: readonly RgbColor[],
  position: number,
  transition: RgbSequenceTransition
): RgbColor {
  if (colors.length === 0) return { r: 245, g: 224, b: 39 };
  if (colors.length === 1) return colors[0];
  const n = colors.length;
  const wrapped = ((position % n) + n) % n;
  const idx = Math.floor(wrapped);
  const nextIdx = (idx + 1) % n;
  if (transition === 'step') {
    return colors[idx];
  }
  const frac = wrapped - idx;
  // Smoothstep easing for silky hardware LED transitions
  const eased = frac * frac * (3 - 2 * frac);
  return mixRgb(colors[idx], colors[nextIdx], eased);
}

/**
 * Estimates remaining battery runtime from the trailing contiguous discharging segment.
 */
export function estimateRemainingText(samples: readonly BatterySample[]): string | null {
  if (samples.length < 3) return null;
  const last = samples[samples.length - 1];
  if (last.charging) return null;

  let startIdx = samples.length - 1;
  while (startIdx > 0 && !samples[startIdx - 1].charging) {
    startIdx--;
  }
  if (samples.length - startIdx < 2) return null;

  const first = samples[startIdx];
  const drop = first.percent - last.percent;
  const elapsedMin = (last.ts - first.ts) / 60000;
  if (drop < 1 || elapsedMin < 1) return null;
  const minPerPct = elapsedMin / drop;
  const remainingMin = Math.round(last.percent * minPerPct);
  if (remainingMin <= 0 || remainingMin > 3600) return null;
  const h = Math.floor(remainingMin / 60);
  const m = remainingMin % 60;
  return h > 0 ? `~${h}h ${m}m` : `~${m}m`;
}
