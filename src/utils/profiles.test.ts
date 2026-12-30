import { describe, expect, it } from 'vitest';
import { SerialTaskQueue } from '../protocols/base';
import {
  BUILTIN_PROFILES,
  estimateRemainingText,
  findProfileById,
  profileRequiresSoftwareMode,
  safeJsonParse,
  sampleSequenceColor,
  sanitizeProfile,
} from './profiles';

describe('profiles & color utilities', () => {
  it('distinguishes Hardware Mode vs Software Mode built-in profiles', () => {
    const byId = Object.fromEntries(BUILTIN_PROFILES.map((p) => [p.id, p]));
    expect(profileRequiresSoftwareMode(byId['builtin-gaming'])).toBe(false);
    expect(profileRequiresSoftwareMode(byId['builtin-stealth'])).toBe(false);
    expect(profileRequiresSoftwareMode(byId['builtin-battery'])).toBe(true);
    expect(profileRequiresSoftwareMode(byId['builtin-night'])).toBe(true);
    expect(findProfileById('builtin-stealth', [])?.id).toBe('builtin-stealth');
    expect(findProfileById('nonexistent', [])).toBeNull();
  });

  it('sanitizes and clamps corrupted profile JSON safely', () => {
    const usedIds = new Set<string>(['dup-id']);
    const sanitized = sanitizeProfile(
      {
        id: 'dup-id',
        name: '  My Custom Profile  ',
        operatingMode: 'software',
        rgbPreset: 'custom',
        logoColor: { r: 999, g: -10, b: 128.4 },
        customColors: [
          { r: 0, g: 255, b: 255 },
          { r: 255, g: 0, b: 128 },
          { r: 245, g: 224, b: 39 },
        ],
        customTransition: 'step',
        speed: 2,
        micColor: { r: 34, g: 197, b: 94 },
        micLedEnabled: false,
        brightness: 180,
        sleepMinutes: -5,
      },
      usedIds
    );

    expect(sanitized).not.toBeNull();
    expect(sanitized!.id).not.toBe('dup-id'); // Deduplicated
    expect(sanitized!.name).toBe('My Custom Profile');
    expect(sanitized!.logoColor).toEqual({ r: 255, g: 0, b: 128 });
    expect(sanitized!.brightness).toBe(100);
    expect(sanitized!.sleepMinutes).toBe(0);
    expect(sanitized!.customColors).toHaveLength(3);
    expect(sanitized!.customTransition).toBe('step');
    expect(sanitized!.speed).toBe(2);

    // Rejects blank names / invalid inputs / arrays
    expect(sanitizeProfile({ name: '   ' })).toBeNull();
    expect(sanitizeProfile(null)).toBeNull();
    expect(sanitizeProfile([])).toBeNull();
  });

  it('blocks prototype pollution keys, builtin ID spoofing, and control/bidi chars', () => {
    const maliciousJson =
      '{"__proto__":{"polluted":true},"constructor":{"bad":1},"profiles":[{"id":"  builtin-gaming","name":"Safe\\u0000\\u202EName\\n","rgbPreset":"static","logoColor":[1,2,3]}]}';
    const parsed = safeJsonParse(maliciousJson) as Record<string, unknown>;
    expect(Object.prototype.hasOwnProperty.call(parsed, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(parsed, 'constructor')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    const list = parsed.profiles as unknown[];
    const clean = sanitizeProfile(list[0]);
    expect(clean).not.toBeNull();
    // Whitespace-padded builtin- ID must be replaced with a fresh custom ID
    expect(clean!.id.startsWith('builtin-')).toBe(false);
    expect(clean!.id.startsWith('custom-')).toBe(true);
    // Control and BiDi override characters must be stripped
    expect(clean!.name).toBe('SafeName');
    // Array passed as logoColor must fall back safely
    expect(clean!.logoColor).toEqual({ r: 245, g: 224, b: 39 });

    // Dangerous IDs like __proto__ or constructor must be replaced
    const protoId = sanitizeProfile({ id: '__proto__', name: 'Test' });
    expect(protoId!.id.startsWith('custom-')).toBe(true);
  });

  it('samples cyclic keyframe sequences in both fade and step modes', () => {
    const stops = [
      { r: 0, g: 0, b: 0 },
      { r: 100, g: 200, b: 50 },
    ];
    expect(sampleSequenceColor(stops, 0.5, 'fade')).toEqual({ r: 50, g: 100, b: 25 });
    expect(sampleSequenceColor(stops, 0.9, 'step')).toEqual({ r: 0, g: 0, b: 0 });
    expect(sampleSequenceColor(stops, 1.0, 'step')).toEqual({ r: 100, g: 200, b: 50 });
    // Wraps cleanly back to start
    expect(sampleSequenceColor(stops, 2.0, 'step')).toEqual({ r: 0, g: 0, b: 0 });
  });

  it('estimates remaining battery strictly over the trailing discharging segment', () => {
    const t0 = 1_700_000_000_000;
    const samples = [
      // Earlier charging segment (must be ignored!)
      { ts: t0, percent: 40, voltageMv: 4100, charging: true },
      { ts: t0 + 10 * 60_000, percent: 60, voltageMv: 4180, charging: true },
      // Active discharging segment: 4% drop in 20 min => 5 min/% => 56% * 5 = 280m = 4h 40m
      { ts: t0 + 20 * 60_000, percent: 60, voltageMv: 3880, charging: false },
      { ts: t0 + 30 * 60_000, percent: 58, voltageMv: 3860, charging: false },
      { ts: t0 + 40 * 60_000, percent: 56, voltageMv: 3840, charging: false },
    ];
    expect(estimateRemainingText(samples)).toBe('~4h 40m');

    // Returns null while currently charging
    expect(
      estimateRemainingText([
        ...samples,
        { ts: t0 + 50 * 60_000, percent: 62, voltageMv: 4150, charging: true },
      ])
    ).toBeNull();
  });

  it('executes SerialTaskQueue tasks strictly FIFO and tracks pendingCount', async () => {
    const queue = new SerialTaskQueue();
    const order: string[] = [];

    const p1 = queue.enqueue(async () => {
      order.push('start-1');
      await new Promise((r) => setTimeout(r, 15));
      order.push('end-1');
      return 1;
    });
    const p2 = queue.enqueue(async () => {
      order.push('start-2');
      throw new Error('boom');
    });
    const p3 = queue.enqueue(async () => {
      order.push('start-3');
      return 3;
    });

    expect(queue.pendingCount).toBe(3);
    expect(await p1).toBe(1);
    await expect(p2).rejects.toThrow('boom');
    expect(await p3).toBe(3);
    expect(queue.pendingCount).toBe(0);
    expect(order).toEqual(['start-1', 'end-1', 'start-2', 'start-3']);
  });
});
