import { describe, expect, it } from 'vitest';
import { TRANSLATIONS } from './translations';

describe('i18n translations', () => {
  it('maintains 100% key parity and non-empty strings between EN and ES', () => {
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    const esKeys = Object.keys(TRANSLATIONS.es).sort();
    expect(esKeys).toEqual(enKeys);

    for (const key of enKeys as (keyof typeof TRANSLATIONS.en)[]) {
      expect(TRANSLATIONS.en[key].trim().length).toBeGreaterThan(0);
      expect(TRANSLATIONS.es[key].trim().length).toBeGreaterThan(0);
    }
  });
});
