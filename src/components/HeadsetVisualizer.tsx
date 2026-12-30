import { memo } from 'react';
import type { HeadsetSeries, HeadsetTelemetry, RgbColor } from '../devices/types';
import { formatHex, getBatteryIndicatorColor } from '../protocols/base';
import { TRANSLATIONS, type Locale } from '../i18n/translations';
import {
  Cable,
  CheckCircle2,
  FlaskConical,
  Mic,
  MicOff,
  Radio,
  Sparkles,
  Zap,
} from 'lucide-react';

interface HeadsetVisualizerProps {
  telemetry: HeadsetTelemetry;
  liveDisplayColor?: RgbColor | null;
  locale: Locale;
  onSwitchDemoSeries?: (series: HeadsetSeries) => void;
}

function rgbToCss(c: RgbColor, alpha = 1): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${alpha})`;
}

function rgbToHexLabel(c: RgbColor): string {
  return `#${[c.r, c.g, c.b]
    .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).toUpperCase().padStart(2, '0'))
    .join('')}`;
}

export const HeadsetVisualizer = memo(function HeadsetVisualizer({
  telemetry,
  liveDisplayColor,
  locale,
  onSwitchDemoSeries,
}: HeadsetVisualizerProps) {
  const t = TRANSLATIONS[locale];
  const { rgb, battery, connectionMode, headsetOnline, model } = telemetry;

  const logoOff = rgb.preset === 'off' || rgb.brightness === 0 || !headsetOnline;
  const isChargingPulse =
    rgb.preset === 'battery' &&
    Boolean(battery.charging) &&
    (battery.percent ?? 0) < 100;
  const isPulsing = !logoOff && (rgb.preset === 'breathing' || isChargingPulse);

  const effectiveLogoColor: RgbColor =
    (rgb.preset === 'spectrum' ||
      rgb.preset === 'dual' ||
      rgb.preset === 'custom' ||
      rgb.preset === 'voice') &&
    liveDisplayColor
      ? liveDisplayColor
      : rgb.preset === 'battery'
        ? battery.charging && (battery.percent ?? 0) >= 100
          ? { r: 34, g: 197, b: 94 }
          : getBatteryIndicatorColor(battery.percent, battery.charging)
        : rgb.logoColor;

  const intensity = logoOff ? 0 : Math.max(0.22, rgb.brightness / 100);
  // In Hardware Mode (e.g. Stealth 0%), the protected Mic LED ring stays active under physical mute control.
  // In Software Mode with preset === 'off' (Max Battery), all 3 zones including Mic LED are turned off.
  const micActive =
    headsetOnline &&
    rgb.micLedEnabled &&
    (telemetry.operatingMode === 'hardware' || rgb.preset !== 'off');

  const statusBadge =
    connectionMode === 'demo'
      ? {
          label: t.demoBadge,
          icon: Sparkles,
          cls: 'bg-[#F5E027]/15 text-[#F5E027] border-[#F5E027]/35',
        }
      : model?.status === 'Verified'
        ? {
            label: t.verified,
            icon: CheckCircle2,
            cls: 'bg-[#F5E027]/15 text-[#F5E027] border-[#F5E027]/40',
          }
        : {
            label: model?.status === 'Experimental' ? t.experimental : t.unlisted,
            icon: FlaskConical,
            cls: 'bg-zinc-800/80 text-zinc-300 border-zinc-700',
          };

  const StatusIcon = statusBadge.icon;

  const dialRadius = 92;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[#23232A] bg-[#141418] p-5 sm:p-6">
      {/* Subtle reactive studio aura */}
      <div
        className={`pointer-events-none absolute top-14 left-1/2 h-64 w-64 -translate-x-1/2 rounded-full blur-3xl transition-all duration-500 ${
          isPulsing ? 'animate-rgb-breath' : ''
        }`}
        style={{
          background: logoOff
            ? 'radial-gradient(circle, rgba(245,224,39,0.04) 0%, transparent 70%)'
            : `radial-gradient(circle, ${rgbToCss(effectiveLogoColor, intensity * 0.28)} 0%, transparent 72%)`,
        }}
      />

      {/* Top status badges */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider ${statusBadge.cls}`}
          >
            <StatusIcon className="h-3.5 w-3.5" />
            {statusBadge.label}
          </span>

          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#23232A] bg-[#0B0B0D]/80 px-2.5 py-1 text-[11px] font-medium text-zinc-300">
            {connectionMode === 'wired' ? (
              <Cable className="h-3.5 w-3.5 text-[#F5E027]" />
            ) : (
              <Radio className="h-3.5 w-3.5 text-[#F5E027]" />
            )}
            {connectionMode === 'wired' ? t.wired : t.wireless}
          </span>
        </div>

        <span className="font-mono text-[11px] text-zinc-500">
          {formatHex(telemetry.vendorId, 4)}:{formatHex(telemetry.productId, 4)}
        </span>
      </div>

      {/* Headset Title */}
      <div className="relative z-10 mt-3">
        <h2 className="font-display text-lg font-semibold text-white sm:text-xl">
          {model?.name ?? telemetry.productName}
        </h2>
        <div className="mt-1 flex items-center gap-2 text-xs">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              headsetOnline
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]'
                : 'bg-amber-400/80'
            }`}
          />
          <span className={headsetOnline ? 'text-emerald-300' : 'text-amber-300'}>
            {headsetOnline ? t.online : t.offline}
          </span>
          {battery.charging && (
            <span className="inline-flex items-center gap-1 text-[#F5E027]">
              <Zap className="h-3 w-3 fill-current" />
              {t.charging}
            </span>
          )}
        </div>
      </div>

      {/* Precision Industrial CNC Telemetry Dial */}
      <div className="relative z-10 my-5 flex flex-col items-center">
        <div className="relative flex h-64 w-64 items-center justify-center select-none">
          <svg
            viewBox="0 0 240 240"
            role="img"
            aria-label={`${model?.name ?? telemetry.productName} — RGB ${logoOff ? 'OFF' : rgbToHexLabel(effectiveLogoColor)}, MIC ${micActive ? rgbToHexLabel(rgb.micColor) : 'OFF'}`}
            className="h-full w-full"
          >
            <defs>
              <radialGradient id="cncDisc" cx="38%" cy="32%" r="72%">
                <stop offset="0%" stopColor="#262630" />
                <stop offset="55%" stopColor="#14141A" />
                <stop offset="100%" stopColor="#0C0C10" />
              </radialGradient>
              <linearGradient id="bevelRing" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#4A4A58" />
                <stop offset="50%" stopColor="#1E1E26" />
                <stop offset="100%" stopColor="#353542" />
              </linearGradient>
            </defs>

            {/* 60 radial precision ticks */}
            {Array.from({ length: 60 }).map((_, i) => {
              const angle = i * 6;
              const major = i % 5 === 0;
              return (
                <line
                  key={i}
                  x1="120"
                  y1={major ? '8' : '12'}
                  x2="120"
                  y2="17"
                  stroke={major ? '#3E3E4D' : '#24242E'}
                  strokeWidth={major ? '1.6' : '1'}
                  strokeLinecap="round"
                  transform={`rotate(${angle} 120 120)`}
                />
              );
            })}

            {/* Outer track ring */}
            <circle
              cx="120"
              cy="120"
              r={dialRadius}
              fill="none"
              stroke="#1C1C24"
              strokeWidth="5"
            />

            {/* Outer 360° Ring = Live Mic Ring LED (glows in micColor when ON, goes dark when OFF) */}
            <circle
              cx="120"
              cy="120"
              r={dialRadius}
              fill="none"
              stroke={micActive ? rgbToCss(rgb.micColor, 0.95) : '#1C1C24'}
              strokeWidth="5"
              style={{
                transition: 'stroke 0.25s ease, filter 0.25s ease, opacity 0.25s ease',
                filter: micActive
                  ? `drop-shadow(0 0 7px ${rgbToCss(rgb.micColor, 0.9)})`
                  : 'none',
              }}
              opacity={micActive ? 0.95 : 0}
            />

            {/* Inner machined CNC disc */}
            <circle
              cx="120"
              cy="120"
              r="76"
              fill="url(#cncDisc)"
              stroke="url(#bevelRing)"
              strokeWidth="2.5"
            />

            {/* Subtle concentric machined grooves */}
            <circle cx="120" cy="120" r="66" fill="none" stroke="#22222B" strokeWidth="0.75" />
            <circle cx="120" cy="120" r="56" fill="none" stroke="#1C1C24" strokeWidth="0.6" />

            {/* Reactive Logo RGB hairline inner ring */}
            {!logoOff && (
              <circle
                cx="120"
                cy="120"
                r="72"
                fill="none"
                stroke={rgbToCss(effectiveLogoColor, intensity * 0.55)}
                strokeWidth="1.5"
                className={isPulsing ? 'animate-rgb-breath' : ''}
              />
            )}
          </svg>

          {/* Center Illuminated Corsair Sails Emblem (dead-center, universal — no model text) */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div
              className={`relative h-16 w-16 transition-all duration-300 ${
                isPulsing ? 'animate-rgb-breath' : ''
              }`}
            >
              {!logoOff && (
                <div
                  className="absolute -inset-4 rounded-full blur-xl"
                  style={{
                    background: `radial-gradient(circle, ${rgbToCss(effectiveLogoColor, intensity * 0.55)} 0%, transparent 72%)`,
                  }}
                />
              )}
              <div
                className="relative h-full w-full"
                style={{
                  filter: logoOff
                    ? 'none'
                    : `drop-shadow(0 0 6px ${rgbToCss(effectiveLogoColor, 0.9)}) drop-shadow(0 0 14px ${rgbToCss(effectiveLogoColor, 0.45)})`,
                }}
              >
                <div
                  className="h-full w-full transition-colors duration-200"
                  style={{
                    backgroundColor: logoOff
                      ? '#2A2A35'
                      : rgbToCss(effectiveLogoColor, Math.max(0.35, intensity)),
                    WebkitMaskImage: "url('./corsair-sails-mask.png')",
                    maskImage: "url('./corsair-sails-mask.png')",
                    WebkitMaskSize: 'contain',
                    maskSize: 'contain',
                    WebkitMaskRepeat: 'no-repeat',
                    maskRepeat: 'no-repeat',
                    WebkitMaskPosition: 'center',
                    maskPosition: 'center',
                  }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Dedicated Live Zone Indicator Pills (Logo RGB + Mic LED) */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] transition ${
              logoOff
                ? 'border-[#23232A] bg-[#0B0B0D]/60 text-zinc-500'
                : 'border-[#2C2C36] bg-[#0B0B0D]/90 text-zinc-200'
            }`}
          >
            <span
              className="h-2.5 w-2.5 rounded-full transition-all"
              style={{
                backgroundColor: logoOff ? '#2B2B36' : rgbToCss(effectiveLogoColor, 1),
                boxShadow: logoOff ? 'none' : `0 0 8px ${rgbToCss(effectiveLogoColor, 0.9)}`,
              }}
            />
            <span className="text-zinc-500">RGB</span>
            <span>{logoOff ? 'OFF' : rgbToHexLabel(effectiveLogoColor)}</span>
          </div>

          <div
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 font-mono text-[11px] transition ${
              micActive
                ? 'border-[#2C2C36] bg-[#0B0B0D]/90 text-zinc-200'
                : 'border-[#23232A] bg-[#0B0B0D]/60 text-zinc-500'
            }`}
          >
            {micActive ? (
              <Mic className="h-3 w-3 text-zinc-300" />
            ) : (
              <MicOff className="h-3 w-3 text-zinc-600" />
            )}
            <span
              className="h-2.5 w-2.5 rounded-full transition-all"
              style={{
                backgroundColor: micActive ? rgbToCss(rgb.micColor, 1) : '#2B2B36',
                boxShadow: micActive ? `0 0 8px ${rgbToCss(rgb.micColor, 0.9)}` : 'none',
              }}
            />
            <span>{micActive ? `MIC ${rgbToHexLabel(rgb.micColor)}` : 'MIC OFF'}</span>
          </div>
        </div>

        {/* Demo Series Switcher */}
        {connectionMode === 'demo' && onSwitchDemoSeries && (
          <div className="mt-3 flex items-center justify-center gap-1.5">
            {(['Virtuoso', 'HS', 'VOID'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSwitchDemoSeries(s)}
                className={`rounded-lg border px-2.5 py-1 font-mono text-[10px] font-semibold transition ${
                  model?.series === s
                    ? 'border-[#F5E027] bg-[#F5E027] text-[#0B0B0D]'
                    : 'border-[#23232A] bg-[#0B0B0D]/80 text-zinc-400 hover:border-zinc-600 hover:text-white'
                }`}
              >
                {s === 'HS' ? 'HS80' : s}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Bottom quick readout strip */}
      <div className="relative z-10 grid grid-cols-3 gap-2 border-t border-[#23232A] pt-4 text-center">
        <div className="rounded-xl bg-[#0B0B0D]/70 px-2 py-2">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
            {t.brightness}
          </div>
          <div className="mt-0.5 font-mono text-sm font-semibold text-white">
            {logoOff ? '0%' : `${rgb.brightness}%`}
          </div>
        </div>
        <div className="rounded-xl bg-[#0B0B0D]/70 px-2 py-2">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
            {t.sleepShort}
          </div>
          <div className="mt-0.5 font-mono text-sm font-semibold text-white">
            {telemetry.sleepTimer.enabled ? `${telemetry.sleepTimer.minutes}m` : 'OFF'}
          </div>
        </div>
        <div className="rounded-xl bg-[#0B0B0D]/70 px-2 py-2">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
            {t.operatingMode}
          </div>
          <div
            className={`mt-0.5 font-mono text-xs font-semibold ${
              telemetry.operatingMode === 'software' ? 'text-[#F5E027]' : 'text-emerald-400'
            }`}
          >
            {telemetry.operatingMode === 'software' ? 'SW' : 'HW'}
          </div>
        </div>
      </div>
    </div>
  );
});
