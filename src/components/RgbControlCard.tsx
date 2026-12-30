import { memo } from 'react';
import type {
  HeadsetTelemetry,
  RgbColor,
  RgbPreset,
  RgbSequenceTransition,
  RgbSpeed,
} from '../devices/types';
import { TRANSLATIONS, type Locale } from '../i18n/translations';
import {
  AudioLines,
  Battery,
  Blend,
  Gauge,
  Info,
  Layers,
  Mic,
  Palette,
  Plus,
  PowerOff,
  Rainbow,
  ShieldCheck,
  Sparkles,
  Sun,
  Waves,
  X,
} from 'lucide-react';

interface RgbControlCardProps {
  telemetry: HeadsetTelemetry;
  locale: Locale;
  onBrightnessChange: (percent: number) => void;
  onPresetChange: (preset: RgbPreset) => void;
  onLogoColorChange: (color: RgbColor) => void;
  onSecondaryColorChange: (color: RgbColor) => void;
  onCustomColorsChange: (colors: RgbColor[]) => void;
  onCustomTransitionChange: (transition: RgbSequenceTransition) => void;
  onSpeedChange: (speed: RgbSpeed) => void;
  onMicColorChange: (color: RgbColor) => void;
  onMicLedToggle: (enabled: boolean) => void;
  onTurnOffLeds: () => void;
  onRestoreHwMode: () => void;
}

const SWATCHES: { name: string; color: RgbColor }[] = [
  { name: 'Corsair Yellow', color: { r: 245, g: 224, b: 39 } },
  { name: 'Pure White', color: { r: 255, g: 255, b: 255 } },
  { name: 'Ice Cyan', color: { r: 0, g: 229, b: 255 } },
  { name: 'Cobalt', color: { r: 59, g: 130, b: 246 } },
  { name: 'Violet', color: { r: 168, g: 85, b: 247 } },
  { name: 'Crimson', color: { r: 239, g: 68, b: 68 } },
  { name: 'Emerald', color: { r: 34, g: 197, b: 94 } },
  { name: 'Amber', color: { r: 249, g: 115, b: 22 } },
];

const SPEED_OPTIONS: readonly RgbSpeed[] = [0.5, 1, 2];

const SEQUENCE_TEMPLATES: readonly { name: string; colors: RgbColor[] }[] = [
  {
    name: 'Cyberpunk',
    colors: [
      { r: 0, g: 229, b: 255 },
      { r: 168, g: 85, b: 247 },
      { r: 236, g: 72, b: 153 },
    ],
  },
  {
    name: 'Sunset',
    colors: [
      { r: 239, g: 68, b: 68 },
      { r: 249, g: 115, b: 22 },
      { r: 245, g: 224, b: 39 },
    ],
  },
  {
    name: 'Aurora',
    colors: [
      { r: 34, g: 197, b: 94 },
      { r: 0, g: 229, b: 255 },
      { r: 59, g: 130, b: 246 },
    ],
  },
  {
    name: 'Corsair Pro',
    colors: [
      { r: 245, g: 224, b: 39 },
      { r: 255, g: 255, b: 255 },
      { r: 0, g: 229, b: 255 },
    ],
  },
];

function rgbToHex(c: RgbColor): string {
  return `#${[c.r, c.g, c.b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0'))
    .join('')}`;
}

function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16) || 0,
    g: parseInt(clean.slice(2, 4), 16) || 0,
    b: parseInt(clean.slice(4, 6), 16) || 0,
  };
}

export const RgbControlCard = memo(function RgbControlCard({
  telemetry,
  locale,
  onBrightnessChange,
  onPresetChange,
  onLogoColorChange,
  onSecondaryColorChange,
  onCustomColorsChange,
  onCustomTransitionChange,
  onSpeedChange,
  onMicColorChange,
  onMicLedToggle,
  onTurnOffLeds,
  onRestoreHwMode,
}: RgbControlCardProps) {
  const t = TRANSLATIONS[locale];
  const { rgb, headsetOnline, model } = telemetry;
  const supportsZones = model?.capabilities.rgbLogo ?? true;
  const isLedsOff = rgb.preset === 'off' || rgb.brightness === 0;
  const supportsSpeed =
    rgb.preset === 'breathing' ||
    rgb.preset === 'spectrum' ||
    rgb.preset === 'dual' ||
    rgb.preset === 'custom';

  const presets: { id: RgbPreset; label: string; icon: typeof Sparkles }[] = [
    { id: 'static', label: t.presetStatic, icon: Palette },
    { id: 'breathing', label: t.presetBreathing, icon: Waves },
    { id: 'spectrum', label: t.presetSpectrum, icon: Rainbow },
    { id: 'dual', label: t.presetDual, icon: Blend },
    { id: 'custom', label: t.presetCustom, icon: Layers },
    { id: 'voice', label: t.presetVoice, icon: AudioLines },
    { id: 'battery', label: t.presetBattery, icon: Battery },
    { id: 'off', label: t.presetOff, icon: PowerOff },
  ];

  const handleUpdateStop = (idx: number, color: RgbColor) => {
    const next = rgb.customColors.map((c, i) => (i === idx ? color : c));
    onCustomColorsChange(next);
  };

  const handleAddStop = () => {
    if (rgb.customColors.length >= 6) return;
    const palette = SWATCHES[rgb.customColors.length % SWATCHES.length].color;
    onCustomColorsChange([...rgb.customColors, { ...palette }]);
  };

  const handleRemoveStop = (idx: number) => {
    if (rgb.customColors.length <= 2) return;
    onCustomColorsChange(rgb.customColors.filter((_, i) => i !== idx));
  };

  const sequencePreviewGradient = (() => {
    const stops = rgb.customColors;
    if (stops.length < 2) return '#F5E027';
    if (rgb.customTransition === 'step') {
      const pct = 100 / stops.length;
      const segs = stops.map(
        (c, i) => `${rgbToHex(c)} ${(i * pct).toFixed(1)}%, ${rgbToHex(c)} ${((i + 1) * pct).toFixed(1)}%`
      );
      return `linear-gradient(90deg, ${segs.join(', ')})`;
    }
    return `linear-gradient(90deg, ${stops.map(rgbToHex).join(', ')})`;
  })();

  const speedLabel = (s: RgbSpeed) =>
    s === 0.5 ? t.speedSlow : s === 2 ? t.speedFast : t.speedNormal;

  return (
    <section className="rounded-2xl border border-[#23232A] bg-[#141418] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#23232A] bg-[#0B0B0D] text-[#F5E027]">
            <Sparkles className="h-5 w-5" />
          </div>
          <h3 className="font-display text-base font-semibold text-white">
            {t.rgbTitle}
          </h3>
        </div>

        {/* One-click Battery Saver LEDs Off button */}
        <button
          type="button"
          onClick={onTurnOffLeds}
          disabled={!headsetOnline}
          className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition disabled:opacity-40 ${
            isLedsOff
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
              : 'border-[#F5E027]/40 bg-[#F5E027]/12 text-[#F5E027] hover:bg-[#F5E027] hover:text-[#0B0B0D]'
          }`}
        >
          <PowerOff className="h-3.5 w-3.5" />
          {isLedsOff ? t.ledsOffActive : t.turnOffLeds}
        </button>
      </div>

      {/* Hardware Brightness Slider (persists in firmware memory!) */}
      <div className="mt-5 rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 p-4">
        <div className="flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-medium text-zinc-200">
            <Sun className="h-4 w-4 text-[#F5E027]" />
            {t.brightness}
          </span>
          <span className="font-mono text-sm font-semibold text-[#F5E027]">
            {rgb.brightness}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          step={5}
          value={rgb.brightness}
          disabled={!headsetOnline}
          aria-label={t.brightness}
          onChange={(e) => onBrightnessChange(Number(e.target.value))}
          className="nocue-slider mt-3 w-full"
        />
      </div>

      {/* RGB Modes & Zone Color Controls */}
      {supportsZones && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            {presets.map((p) => {
              const Icon = p.icon;
              const active = rgb.preset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={!headsetOnline}
                  onClick={() => onPresetChange(p.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-40 ${
                    active
                      ? 'border-[#F5E027] bg-[#F5E027] text-[#0B0B0D]'
                      : 'border-[#23232A] bg-[#0B0B0D]/70 text-zinc-300 hover:border-zinc-600 hover:text-white'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {p.label}
                </button>
              );
            })}
          </div>

          {/* Speed selector for animated modes (keeps safe RF interval, scales phase step) */}
          {supportsSpeed && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 px-3.5 py-2.5 text-xs">
              <span className="flex items-center gap-1.5 font-medium text-zinc-300">
                <Gauge className="h-3.5 w-3.5 text-[#F5E027]" />
                {t.effectSpeed}
              </span>
              <div className="flex items-center rounded-lg border border-[#23232A] bg-[#141418] p-0.5 font-mono text-[11px]">
                {SPEED_OPTIONS.map((sp) => (
                  <button
                    key={sp}
                    type="button"
                    disabled={!headsetOnline}
                    onClick={() => onSpeedChange(sp)}
                    className={`rounded-md px-2.5 py-1 transition disabled:opacity-40 ${
                      rgb.speed === sp
                        ? 'bg-[#F5E027] font-semibold text-[#0B0B0D]'
                        : 'text-zinc-400 hover:text-white'
                    }`}
                  >
                    {speedLabel(sp)}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Custom Keyframe Sequence Editor (visible only in 'custom' mode) */}
          {rgb.preset === 'custom' && (
            <div className="mt-3 rounded-xl border border-[#F5E027]/30 bg-[#0B0B0D]/80 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-semibold text-white">
                  <Layers className="h-3.5 w-3.5 text-[#F5E027]" />
                  {t.sequenceTitle}
                  <span className="font-mono text-[10px] font-normal text-zinc-500">
                    ({rgb.customColors.length}/6)
                  </span>
                </span>

                <div className="flex items-center rounded-lg border border-[#23232A] bg-[#141418] p-0.5 text-[11px]">
                  {(
                    [
                      { id: 'fade', label: t.sequenceTransitionFade },
                      { id: 'step', label: t.sequenceTransitionStep },
                    ] as const
                  ).map((tr) => (
                    <button
                      key={tr.id}
                      type="button"
                      disabled={!headsetOnline}
                      onClick={() => onCustomTransitionChange(tr.id)}
                      className={`rounded-md px-2 py-0.5 font-medium transition disabled:opacity-40 ${
                        rgb.customTransition === tr.id
                          ? 'bg-[#F5E027] font-semibold text-[#0B0B0D]'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      {tr.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Live Gradient / Step Bar Preview */}
              <div
                className="mt-3 h-3 w-full rounded-full ring-1 ring-white/15"
                style={{ background: sequencePreviewGradient }}
              />

              {/* Editable Color Stops */}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {rgb.customColors.map((c, idx) => (
                  <div
                    key={idx}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A2A34] bg-[#141418] px-2 py-1"
                  >
                    <input
                      type="color"
                      disabled={!headsetOnline}
                      aria-label={`${t.sequenceTitle} #${idx + 1}`}
                      value={rgbToHex(c)}
                      onChange={(e) => handleUpdateStop(idx, hexToRgb(e.target.value))}
                      className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
                    />
                    <span className="font-mono text-[10px] uppercase text-zinc-300">
                      {rgbToHex(c)}
                    </span>
                    {rgb.customColors.length > 2 && (
                      <button
                        type="button"
                        disabled={!headsetOnline}
                        onClick={() => handleRemoveStop(idx)}
                        className="text-zinc-500 transition hover:text-red-400 disabled:opacity-40"
                        title={t.sequenceRemoveStop}
                        aria-label={`${t.sequenceRemoveStop} #${idx + 1}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}

                {rgb.customColors.length < 6 && (
                  <button
                    type="button"
                    disabled={!headsetOnline}
                    onClick={handleAddStop}
                    className="inline-flex items-center gap-1 rounded-lg border border-dashed border-[#3A3A48] bg-[#141418]/60 px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 transition hover:border-[#F5E027]/60 hover:text-[#F5E027] disabled:opacity-40"
                  >
                    <Plus className="h-3 w-3" />
                    {t.sequenceAddStop}
                  </button>
                )}
              </div>

              {/* Quick Sequence Templates */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#1E1E26] pt-2.5">
                <span className="mr-1 text-[10px] uppercase tracking-wider text-zinc-500">
                  {t.sequencePresets}:
                </span>
                {SEQUENCE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.name}
                    type="button"
                    disabled={!headsetOnline}
                    onClick={() => onCustomColorsChange(tpl.colors.map((c) => ({ ...c })))}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#23232A] bg-[#141418] px-2 py-0.5 text-[10px] font-medium text-zinc-300 transition hover:border-[#F5E027]/50 hover:text-white disabled:opacity-40"
                  >
                    <span
                      className="h-2 w-4 rounded-full"
                      style={{
                        background: `linear-gradient(90deg, ${tpl.colors.map(rgbToHex).join(', ')})`,
                      }}
                    />
                    {tpl.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Voice Reactive active indicator */}
          {rgb.preset === 'voice' && rgb.liveModeActive && (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-200">
              <AudioLines className="h-4 w-4 shrink-0 animate-pulse text-emerald-400" />
              <span>{t.voiceReactiveActive}</span>
            </div>
          )}

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {/* Earcup Logo Color (+ Secondary Color when Dual Fade or Voice Reactive is active) */}
            <div className="rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 p-3.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-300">{t.logoColor}</span>
                <label className="flex cursor-pointer items-center gap-2">
                  <span className="font-mono text-[11px] uppercase text-zinc-400">
                    {rgbToHex(rgb.logoColor)}
                  </span>
                  <input
                    type="color"
                    disabled={!headsetOnline}
                    aria-label={t.logoColor}
                    value={rgbToHex(rgb.logoColor)}
                    onChange={(e) => onLogoColorChange(hexToRgb(e.target.value))}
                    className="h-7 w-9 cursor-pointer rounded border border-[#32323D] bg-transparent p-0.5"
                  />
                </label>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {SWATCHES.map((s) => {
                  const hex = rgbToHex(s.color);
                  const selected = rgbToHex(rgb.logoColor).toLowerCase() === hex.toLowerCase();
                  return (
                    <button
                      key={s.name}
                      type="button"
                      disabled={!headsetOnline}
                      title={s.name}
                      aria-label={s.name}
                      onClick={() => onLogoColorChange(s.color)}
                      className={`h-6 w-6 rounded-full border transition hover:scale-110 disabled:opacity-40 ${
                        selected
                          ? 'border-white ring-2 ring-[#F5E027] ring-offset-2 ring-offset-[#0B0B0D]'
                          : 'border-white/20'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  );
                })}
              </div>

              {(rgb.preset === 'dual' || rgb.preset === 'voice') && (
                <div className="mt-3.5 border-t border-[#23232A] pt-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-400">
                      {t.secondaryColor}
                    </span>
                    <label className="flex cursor-pointer items-center gap-2">
                      <span className="font-mono text-[11px] uppercase text-zinc-400">
                        {rgbToHex(rgb.secondaryColor)}
                      </span>
                      <input
                        type="color"
                        disabled={!headsetOnline}
                        aria-label={t.secondaryColor}
                        value={rgbToHex(rgb.secondaryColor)}
                        onChange={(e) => onSecondaryColorChange(hexToRgb(e.target.value))}
                        className="h-7 w-9 cursor-pointer rounded border border-[#32323D] bg-transparent p-0.5"
                      />
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Mic Ring LED Control */}
            <div className="rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 p-3.5">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                  <Mic className="h-3.5 w-3.5 text-[#F5E027]" />
                  {t.micLedColor}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={rgb.micLedEnabled}
                  aria-label={t.micLedToggle}
                  disabled={!headsetOnline}
                  onClick={() => onMicLedToggle(!rgb.micLedEnabled)}
                  className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors disabled:opacity-40 ${
                    rgb.micLedEnabled ? 'bg-[#F5E027]' : 'bg-zinc-700'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 translate-y-0.5 rounded-full bg-[#0B0B0D] transition-transform ${
                      rgb.micLedEnabled ? 'translate-x-4.5' : 'translate-x-0.5'
                    }`}
                  />
                </button>
              </div>

              <div className="mt-3 flex items-center justify-between">
                <span className="text-[11px] text-zinc-500">{t.micLedToggle}</span>
                <label className="flex cursor-pointer items-center gap-2">
                  <span className="font-mono text-[11px] uppercase text-zinc-400">
                    {rgbToHex(rgb.micColor)}
                  </span>
                  <input
                    type="color"
                    disabled={!headsetOnline || !rgb.micLedEnabled}
                    aria-label={t.micLedColor}
                    value={rgbToHex(rgb.micColor)}
                    onChange={(e) => onMicColorChange(hexToRgb(e.target.value))}
                    className="h-7 w-9 cursor-pointer rounded border border-[#32323D] bg-transparent p-0.5 disabled:opacity-40"
                  />
                </label>
              </div>
            </div>
          </div>

          {/* Software Mode notice when Live RGB is active */}
          {telemetry.operatingMode === 'software' && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#F5E027]/30 bg-[#F5E027]/8 px-3.5 py-2.5 text-xs text-zinc-300">
              <div className="flex items-start gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#F5E027]" />
                <span>{t.swModeNotice}</span>
              </div>
              <button
                type="button"
                onClick={onRestoreHwMode}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#F5E027]/50 bg-[#0B0B0D] px-2.5 py-1.5 text-[11px] font-semibold text-[#F5E027] hover:bg-[#F5E027] hover:text-[#0B0B0D]"
              >
                <ShieldCheck className="h-3.5 w-3.5" />
                {t.returnHwMode}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
});
