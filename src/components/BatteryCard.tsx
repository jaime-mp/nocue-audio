import { memo, useMemo } from 'react';
import type { BatterySample, HeadsetTelemetry } from '../devices/types';
import { TRANSLATIONS, type Locale } from '../i18n/translations';
import { estimateRemainingText } from '../utils/profiles';
import {
  AlertTriangle,
  BatteryCharging,
  BatteryFull,
  BatteryLow,
  BatteryMedium,
  BatteryWarning,
  Bell,
  BellOff,
  Cpu,
  Leaf,
  RefreshCw,
  ShieldCheck,
  TrendingDown,
} from 'lucide-react';

interface BatteryCardProps {
  telemetry: HeadsetTelemetry;
  batteryHistory: BatterySample[];
  locale: Locale;
  pollIntervalSec: number;
  isRefreshing: boolean;
  notifyEnabled: boolean;
  notifyLowThreshold: number;
  notifyOnFull: boolean;
  autoBatterySaver: boolean;
  onRefresh: () => void;
  onChangePollInterval: (sec: number) => void;
  onRestoreHwMode: () => void;
  onToggleNotifications: () => void;
  onChangeNotifyThreshold: (pct: number) => void;
  onToggleNotifyFull: () => void;
  onToggleAutoBatterySaver: () => void;
}

const POLL_OPTIONS = [0, 15, 30, 60] as const;
const THRESHOLD_OPTIONS = [15, 20, 25, 30] as const;

export const BatteryCard = memo(function BatteryCard({
  telemetry,
  batteryHistory,
  locale,
  pollIntervalSec,
  isRefreshing,
  notifyEnabled,
  notifyLowThreshold,
  notifyOnFull,
  autoBatterySaver,
  onRefresh,
  onChangePollInterval,
  onRestoreHwMode,
  onToggleNotifications,
  onChangeNotifyThreshold,
  onToggleNotifyFull,
  onToggleAutoBatterySaver,
}: BatteryCardProps) {
  const t = TRANSLATIONS[locale];
  const { battery, headsetOnline, dongleFirmware, headsetFirmware, pollingRateHz, operatingMode } =
    telemetry;

  const sparkline = useMemo(() => {
    if (batteryHistory.length < 2) return null;
    const pts = batteryHistory.slice(-40);
    const coords = pts.map((s, idx) => {
      const x = (idx / Math.max(1, pts.length - 1)) * 320;
      const y = 40 - (Math.max(0, Math.min(100, s.percent)) / 100) * 34;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });
    const line = coords.join(' ');
    const area = `0,42 ${line} 320,42`;
    const [lastX, lastY] = coords[coords.length - 1].split(',');
    const remaining = estimateRemainingText(batteryHistory);
    return { line, area, lastX, lastY, remaining };
  }, [batteryHistory]);

  const pct = battery.percent;
  const isCritical = pct !== null && pct <= 15 && !battery.charging;
  const isLow = pct !== null && pct > 15 && pct <= 30 && !battery.charging;

  const BatteryIcon = battery.charging
    ? BatteryCharging
    : pct === null
      ? BatteryWarning
      : pct <= 15
        ? BatteryWarning
        : pct <= 35
          ? BatteryLow
          : pct <= 75
            ? BatteryMedium
            : BatteryFull;

  const barColor = battery.charging
    ? 'bg-[#F5E027]'
    : pct === null
      ? 'bg-zinc-700'
      : pct <= 15
        ? 'bg-red-500'
        : pct <= 30
          ? 'bg-amber-400'
          : 'bg-emerald-400';

  return (
    <section className="rounded-2xl border border-[#23232A] bg-[#141418] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#23232A] bg-[#0B0B0D] text-[#F5E027]">
            <BatteryIcon className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-semibold text-white">
              {t.batteryTitle}
            </h3>
            <p className="text-xs text-zinc-400">
              {!headsetOnline
                ? t.dongleOnly
                : battery.charging
                  ? t.charging
                  : t.discharging}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Polling selector */}
          <div className="flex items-center rounded-lg border border-[#23232A] bg-[#0B0B0D] p-0.5 text-[11px]">
            {POLL_OPTIONS.map((sec) => (
              <button
                key={sec}
                type="button"
                onClick={() => onChangePollInterval(sec)}
                className={`rounded-md px-2 py-1 font-mono transition ${
                  pollIntervalSec === sec
                    ? 'bg-[#F5E027] font-semibold text-[#0B0B0D]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {sec === 0 ? t.pollingOff : `${sec}s`}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#23232A] bg-[#1A1A20] px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-[#F5E027]/50 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? 'animate-spin text-[#F5E027]' : ''}`} />
            {t.refreshNow}
          </button>
        </div>
      </div>

      {/* Main Percentage & Progress Bar */}
      <div className="mt-5 flex items-end justify-between gap-4">
        <div className="flex items-baseline gap-2">
          <span className="font-mono text-5xl font-semibold tracking-tight text-white">
            {pct !== null ? `${pct}` : '--'}
          </span>
          <span className="font-mono text-xl text-zinc-500">%</span>
        </div>

        {battery.voltageMv && (
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-zinc-500">
              {t.voltage}
            </div>
            <div className="font-mono text-sm font-medium text-zinc-300">
              {(battery.voltageMv / 1000).toFixed(2)} V ({battery.voltageMv} mV)
            </div>
          </div>
        )}
      </div>

      {/* Segmented high-contrast progress bar */}
      <div className="mt-3 h-3 w-full overflow-hidden rounded-full bg-[#0B0B0D] p-0.5 ring-1 ring-[#23232A]">
        <div
          className={`h-full rounded-full transition-all duration-500 ${barColor}`}
          style={{ width: `${Math.max(pct ? 4 : 0, Math.min(100, pct ?? 0))}%` }}
        />
      </div>

      {/* Low / Critical battery alert */}
      {(isCritical || isLow) && (
        <div
          className={`mt-4 flex items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
            isCritical
              ? 'border-red-500/40 bg-red-500/10 text-red-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{isCritical ? t.criticalBatteryAlert : t.lowBatteryAlert}</span>
        </div>
      )}

      {/* Telemetry metadata grid */}
      <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
            <Cpu className="h-3 w-3" />
            {t.dongleFw}
          </div>
          <div className="mt-1 font-mono text-xs font-medium text-zinc-200">
            {dongleFirmware ?? '—'}
          </div>
        </div>

        <div className="rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 px-3 py-2.5">
          <div className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-zinc-500">
            <Cpu className="h-3 w-3" />
            {t.headsetFw}
          </div>
          <div className="mt-1 font-mono text-xs font-medium text-zinc-200">
            {headsetFirmware ?? '—'}
          </div>
        </div>

        <div className="rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 px-3 py-2.5">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
            {t.pollingRate}
          </div>
          <div className="mt-1 font-mono text-xs font-medium text-zinc-200">
            {pollingRateHz ? `${pollingRateHz} Hz` : '—'}
          </div>
        </div>

        <div className="rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 px-3 py-2.5">
          <div className="text-[10px] uppercase tracking-wider text-zinc-500">
            {t.operatingMode}
          </div>
          <div className="mt-1 flex items-center justify-between gap-1">
            <span
              className={`font-mono text-xs font-semibold ${
                operatingMode === 'software' ? 'text-[#F5E027]' : 'text-emerald-400'
              }`}
            >
              {operatingMode === 'software' ? 'SW' : t.hwMode}
            </span>
            {operatingMode === 'software' && (
              <button
                type="button"
                onClick={onRestoreHwMode}
                className="inline-flex items-center gap-1 rounded bg-[#F5E027]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#F5E027] hover:bg-[#F5E027]/25"
                title={t.returnHwMode}
              >
                <ShieldCheck className="h-3 w-3" />
                HW
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Session Battery History Sparkline */}
      {sparkline && (
        <div className="mt-4 rounded-xl border border-[#23232A] bg-[#0B0B0D]/70 px-3.5 py-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1.5 font-medium text-zinc-400">
              <TrendingDown className="h-3.5 w-3.5 text-[#F5E027]" />
              {t.batteryHistory}
            </span>
            <span className="font-mono text-[10px] text-zinc-500">
              {sparkline.remaining
                ? `${t.estRemaining}: ${sparkline.remaining}`
                : `${batteryHistory.length} ${t.historyPts}`}
            </span>
          </div>
          <svg
            viewBox="0 0 320 44"
            role="img"
            aria-label={t.batteryHistory}
            className="mt-2 h-11 w-full overflow-visible"
            preserveAspectRatio="none"
          >
            <defs>
              <linearGradient id="battSparkFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#F5E027" stopOpacity="0.28" />
                <stop offset="100%" stopColor="#F5E027" stopOpacity="0" />
              </linearGradient>
            </defs>
            <polygon points={sparkline.area} fill="url(#battSparkFill)" />
            <polyline
              points={sparkline.line}
              fill="none"
              stroke="#F5E027"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx={sparkline.lastX} cy={sparkline.lastY} r="3" fill="#F5E027" />
          </svg>
        </div>
      )}

      {/* OS Battery Notifications & Auto-Stealth Bar */}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2.5 border-t border-[#23232A] pt-3.5 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleNotifications}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
              notifyEnabled
                ? 'border-[#F5E027]/45 bg-[#F5E027]/12 text-[#F5E027]'
                : 'border-[#23232A] bg-[#0B0B0D] text-zinc-400 hover:text-white'
            }`}
          >
            {notifyEnabled ? <Bell className="h-3.5 w-3.5" /> : <BellOff className="h-3.5 w-3.5" />}
            {notifyEnabled ? t.alertsEnabled : t.alertsEnable}
          </button>

          <button
            type="button"
            onClick={onToggleAutoBatterySaver}
            title={t.autoSaverTitle}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
              autoBatterySaver
                ? 'border-emerald-500/45 bg-emerald-500/12 text-emerald-300'
                : 'border-[#23232A] bg-[#0B0B0D] text-zinc-400 hover:text-white'
            }`}
          >
            <Leaf className="h-3.5 w-3.5" />
            {t.autoSaverLabel}
          </button>
        </div>

        {(notifyEnabled || autoBatterySaver) && (
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
            <span>{t.alertsLowAt}:</span>
            <div className="flex items-center rounded-md border border-[#23232A] bg-[#0B0B0D] p-0.5 font-mono">
              {THRESHOLD_OPTIONS.map((th) => (
                <button
                  key={th}
                  type="button"
                  onClick={() => onChangeNotifyThreshold(th)}
                  className={`rounded px-1.5 py-0.5 text-[10px] transition ${
                    notifyLowThreshold === th
                      ? 'bg-[#F5E027] font-semibold text-[#0B0B0D]'
                      : 'text-zinc-400 hover:text-white'
                  }`}
                >
                  {th}%
                </button>
              ))}
            </div>
            {notifyEnabled && (
              <label className="inline-flex cursor-pointer items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={notifyOnFull}
                  onChange={onToggleNotifyFull}
                  className="accent-[#F5E027]"
                />
                <span>{t.alertsFull}</span>
              </label>
            )}
          </div>
        )}
      </div>
    </section>
  );
});
