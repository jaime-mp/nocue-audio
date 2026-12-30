import { memo, useEffect, useRef, useState } from 'react';
import {
  OFFICIAL_EQ_FREQUENCIES,
  OFFICIAL_EQ_PRESETS,
  type HeadsetTelemetry,
} from '../devices/types';
import { TRANSLATIONS, type Locale } from '../i18n/translations';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  Headphones,
  Info,
  Leaf,
  Mic,
  Moon,
  RotateCcw,
  Sliders,
  Volume2,
} from 'lucide-react';

interface AudioSettingsCardProps {
  telemetry: HeadsetTelemetry;
  locale: Locale;
  isResetting: boolean;
  onSleepTimerChange: (minutes: number) => void;
  onPowerSavingChange: (enabled: boolean) => void;
  onSidetoneChange: (enabled: boolean, level: number) => void;
  onResetToDefaults: () => void;
}

const SLEEP_PRESETS = [0, 5, 10, 15, 30, 60] as const;

export const AudioSettingsCard = memo(function AudioSettingsCard({
  telemetry,
  locale,
  isResetting,
  onSleepTimerChange,
  onPowerSavingChange,
  onSidetoneChange,
  onResetToDefaults,
}: AudioSettingsCardProps) {
  const t = TRANSLATIONS[locale];
  const { sleepTimer, powerSaving, sidetone, headsetOnline } = telemetry;

  const [eqExpanded, setEqExpanded] = useState(false);
  const [selectedEq, setSelectedEq] = useState<string>('FPS Competition');
  const [copiedPreset, setCopiedPreset] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const confirmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleResetClick = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      if (confirmTimerRef.current) clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = setTimeout(() => {
        setConfirmReset(false);
        confirmTimerRef.current = null;
      }, 4000);
      return;
    }
    if (confirmTimerRef.current) {
      clearTimeout(confirmTimerRef.current);
      confirmTimerRef.current = null;
    }
    setConfirmReset(false);
    onResetToDefaults();
  };

  const activeSleepMinutes = sleepTimer.enabled ? sleepTimer.minutes : 0;

  const handleCopyEqApo = async () => {
    const gains = OFFICIAL_EQ_PRESETS[selectedEq] ?? OFFICIAL_EQ_PRESETS['Pure Direct'];
    const pairs = OFFICIAL_EQ_FREQUENCIES.map((f, i) => `${f} ${gains[i]}`).join('; ');
    const config = `# NoCUE Audio — Corsair Virtuoso "${selectedEq}" Preset for Equalizer APO\nGraphicEQ: ${pairs}\n`;
    try {
      await navigator.clipboard.writeText(config);
      setCopiedPreset(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopiedPreset(false);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      // Ignore clipboard write errors in restricted contexts
    }
  };

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-[#23232A] bg-[#141418] p-5 sm:p-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#23232A] bg-[#0B0B0D] text-[#F5E027]">
            <Sliders className="h-5 w-5" />
          </div>
          <h3 className="font-display text-base font-semibold text-white">
            {t.audioHwTitle}
          </h3>
        </div>

        {/* Sleep Timer */}
        <div className="mt-5 rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Moon className="h-4 w-4 text-[#F5E027]" />
                {t.sleepTimer}
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-500">{t.sleepTimerDesc}</p>
            </div>
            <span className="font-mono text-sm font-semibold text-[#F5E027]">
              {activeSleepMinutes === 0
                ? t.sleepDisabled
                : `${activeSleepMinutes} ${t.minutes}`}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {SLEEP_PRESETS.map((m) => (
              <button
                key={m}
                type="button"
                disabled={!headsetOnline}
                onClick={() => onSleepTimerChange(m)}
                className={`rounded-lg border px-2.5 py-1 font-mono text-xs transition disabled:opacity-40 ${
                  activeSleepMinutes === m
                    ? 'border-[#F5E027] bg-[#F5E027] font-semibold text-[#0B0B0D]'
                    : 'border-[#23232A] bg-[#141418] text-zinc-300 hover:border-zinc-600'
                }`}
              >
                {m === 0 ? 'OFF' : `${m}m`}
              </button>
            ))}
          </div>

          <input
            type="range"
            min={0}
            max={90}
            step={1}
            value={activeSleepMinutes}
            disabled={!headsetOnline}
            aria-label={t.sleepTimer}
            onChange={(e) => onSleepTimerChange(Number(e.target.value))}
            className="nocue-slider mt-3 w-full"
          />
        </div>

        {/* Power Saving Mode */}
        {powerSaving !== null && (
          <div className="mt-3 flex items-center justify-between gap-4 rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 p-4">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
                <Leaf className="h-4 w-4 text-emerald-400" />
                {t.powerSaving}
              </div>
              <p className="mt-0.5 text-[11px] text-zinc-500">{t.powerSavingDesc}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={powerSaving}
              aria-label={t.powerSaving}
              disabled={!headsetOnline}
              onClick={() => onPowerSavingChange(!powerSaving)}
              className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors disabled:opacity-40 ${
                powerSaving ? 'bg-[#F5E027]' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`inline-block h-5 w-5 translate-y-0.5 rounded-full bg-[#0B0B0D] transition-transform ${
                  powerSaving ? 'translate-x-5.5' : 'translate-x-0.5'
                }`}
              />
            </button>
          </div>
        )}

        {/* Sidetone (HID when supported by firmware, otherwise Windows Audio Mixer guidance) */}
        <div className="mt-3 rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Mic className="h-4 w-4 text-[#F5E027]" />
              {t.sidetone}
            </div>
            {sidetone.supported === true && (
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs text-[#F5E027]">
                  {sidetone.enabled ? `${sidetone.level}%` : 'OFF'}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={sidetone.enabled}
                  aria-label={t.sidetone}
                  disabled={!headsetOnline}
                  onClick={() => onSidetoneChange(!sidetone.enabled, sidetone.level || 40)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors disabled:opacity-40 ${
                    sidetone.enabled ? 'bg-[#F5E027]' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 translate-y-0.5 rounded-full bg-[#0B0B0D] transition-transform ${
                      sidetone.enabled ? 'translate-x-4.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>
            )}
          </div>

          {sidetone.supported === true ? (
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={sidetone.enabled ? sidetone.level : 0}
              disabled={!headsetOnline}
              aria-label={t.sidetone}
              onChange={(e) => {
                const v = Number(e.target.value);
                onSidetoneChange(v > 0, v);
              }}
              className="nocue-slider mt-3 w-full"
            />
          ) : (
            <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-zinc-800 bg-[#141418] p-3 text-xs text-zinc-400">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#F5E027]" />
              <div>
                <div className="font-medium text-zinc-200">{t.sidetoneUnsupportedTitle}</div>
                <p className="mt-1 leading-relaxed">{t.sidetoneUnsupportedDesc}</p>
              </div>
            </div>
          )}
        </div>

        {/* Voice Prompts info */}
        <div className="mt-3 flex items-start gap-2.5 rounded-xl border border-[#23232A] bg-[#0B0B0D]/50 p-3.5 text-xs text-zinc-400">
          <Volume2 className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
          <div>
            <span className="font-semibold text-zinc-300">{t.voicePrompts}: </span>
            {t.voicePromptsNote}
          </div>
        </div>

        {/* Reset to Factory Defaults */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#23232A] pt-4">
          <p className="max-w-md text-[11px] leading-relaxed text-zinc-500">
            {t.resetDefaultsDesc}
          </p>
          <button
            type="button"
            disabled={!headsetOnline || isResetting}
            onClick={handleResetClick}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-40 ${
              confirmReset
                ? 'border-amber-400 bg-amber-400 text-[#0B0B0D]'
                : 'border-[#32323D] bg-[#0B0B0D] text-zinc-200 hover:border-[#F5E027]/60 hover:text-[#F5E027]'
            }`}
          >
            <RotateCcw className={`h-3.5 w-3.5 ${isResetting ? 'animate-spin' : ''}`} />
            {confirmReset ? t.resetDefaultsConfirm : t.resetDefaults}
          </button>
        </div>
      </div>

      {/* Discreet EQ & 7.1 Surround Recommendation Card */}
      <div className="rounded-2xl border border-[#23232A] bg-[#141418] p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#23232A] bg-[#0B0B0D] text-zinc-300">
              <Headphones className="h-4 w-4" />
            </div>
            <div>
              <h4 className="font-display text-sm font-semibold text-white">
                {t.eqCardTitle}
              </h4>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">{t.eqCardDesc}</p>
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <a
            href="https://sourceforge.net/projects/equalizerapo/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#23232A] bg-[#0B0B0D] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-[#F5E027]/50 hover:text-[#F5E027]"
          >
            Equalizer APO + Peace GUI
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href="https://apps.microsoft.com/detail/9n0866fs04w8"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#23232A] bg-[#0B0B0D] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-[#F5E027]/50 hover:text-[#F5E027]"
          >
            Dolby Access (Atmos / Spatial)
            <ExternalLink className="h-3 w-3" />
          </a>
          <button
            type="button"
            onClick={() => setEqExpanded((v) => !v)}
            className="ml-auto inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-400 hover:text-white"
          >
            {t.eqShowPresets}
            {eqExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
        </div>

        {eqExpanded && (
          <div className="mt-3 rounded-xl border border-[#23232A] bg-[#0B0B0D] p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {Object.keys(OFFICIAL_EQ_PRESETS).map((name) => (
                  <button
                    key={name}
                    type="button"
                    onClick={() => setSelectedEq(name)}
                    className={`rounded-md px-2 py-1 text-[11px] font-medium transition ${
                      selectedEq === name
                        ? 'bg-[#F5E027] font-semibold text-[#0B0B0D]'
                        : 'bg-[#141418] text-zinc-400 hover:text-white'
                    }`}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopyEqApo}
                className="inline-flex items-center gap-1 rounded-md border border-[#23232A] bg-[#141418] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-[#F5E027]/50 hover:text-[#F5E027]"
              >
                {copiedPreset ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                {copiedPreset ? t.eqCopied : t.eqCopyPreset}
              </button>
            </div>

            {/* Mini 10-band visualizer */}
            <div className="mt-3 grid grid-cols-10 gap-1.5 text-center">
              {OFFICIAL_EQ_FREQUENCIES.map((freq, idx) => {
                const gain = OFFICIAL_EQ_PRESETS[selectedEq][idx];
                const pct = ((gain + 6) / 12) * 100;
                return (
                  <div key={freq} className="flex flex-col items-center">
                    <span className="font-mono text-[10px] text-zinc-400">
                      {gain > 0 ? `+${gain}` : gain}
                    </span>
                    <div className="relative my-1.5 h-12 w-2 rounded-full bg-[#1E1E26]">
                      <div
                        className="absolute bottom-0 left-0 right-0 rounded-full bg-[#F5E027]"
                        style={{ height: `${Math.max(8, Math.min(100, pct))}%` }}
                      />
                    </div>
                    <span className="font-mono text-[9px] text-zinc-500">
                      {freq >= 1000 ? `${freq / 1000}k` : freq}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
});
