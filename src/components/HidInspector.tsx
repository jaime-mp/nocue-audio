import { memo, useEffect, useRef, useState } from 'react';
import type {
  HidDeviceDiagnostics,
  HidLogEntry,
  PropertyScanResult,
} from '../devices/types';
import { buildGithubIssueMarkdown, formatHex } from '../protocols/base';
import { TRANSLATIONS, type Locale } from '../i18n/translations';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Pause,
  Play,
  Radar,
  Terminal,
  Trash2,
} from 'lucide-react';

interface HidInspectorProps {
  logs: HidLogEntry[];
  diagnostics: HidDeviceDiagnostics | null;
  scanResults: PropertyScanResult[];
  scanning: boolean;
  paused: boolean;
  locale: Locale;
  onScanProperties: () => void;
  onTogglePause: () => void;
  onClear: () => void;
}

export const HidInspector = memo(function HidInspector({
  logs,
  diagnostics,
  scanResults,
  scanning,
  paused,
  locale,
  onScanProperties,
  onTogglePause,
  onClear,
}: HidInspectorProps) {
  const t = TRANSLATIONS[locale];
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopyIssue = async () => {
    if (!diagnostics) return;
    const md = buildGithubIssueMarkdown(diagnostics, logs, scanResults);
    try {
      await navigator.clipboard.writeText(md);
      setCopied(true);
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2200);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <section className="rounded-2xl border border-[#23232A] bg-[#141418]">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex items-center gap-3 text-left"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#23232A] bg-[#0B0B0D] text-[#F5E027]">
            <Terminal className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display text-sm font-semibold text-white">
                {t.hidInspectorTitle}
              </h3>
              <span className="rounded-full bg-[#0B0B0D] px-2 py-0.5 font-mono text-[10px] text-zinc-400">
                {logs.length}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500">{t.hidInspectorSubtitle}</p>
          </div>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {diagnostics && (
            <button
              type="button"
              onClick={handleCopyIssue}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5E027]/40 bg-[#F5E027]/10 px-3 py-1.5 text-xs font-semibold text-[#F5E027] transition hover:bg-[#F5E027] hover:text-[#0B0B0D]"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? t.copiedIssue : t.copyGithubIssue}
            </button>
          )}

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#23232A] bg-[#0B0B0D] px-2.5 py-1.5 text-xs text-zinc-300 hover:text-white"
            aria-expanded={open}
            aria-label={t.expandInspector}
          >
            {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-[#23232A] p-5">
          {/* Device Collection Descriptor Summary */}
          {diagnostics && (
            <div className="mb-4 rounded-xl border border-[#23232A] bg-[#0B0B0D] p-3.5">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 font-mono text-[11px] text-zinc-300">
                <span>
                  VID: <strong className="text-[#F5E027]">{diagnostics.vendorId}</strong>
                </span>
                <span>
                  PID: <strong className="text-[#F5E027]">{diagnostics.productId}</strong>
                </span>
                <span>
                  {t.hidProtocol}: <strong className="text-white">{diagnostics.protocol}</strong>
                </span>
                <span>
                  {t.hidCollections}:{' '}
                  <strong className="text-white">{diagnostics.collections.length}</strong>
                </span>
              </div>
              <div className="mt-2 space-y-1 font-mono text-[11px] text-zinc-400">
                {diagnostics.collections.map((c, idx) => (
                  <div key={idx} className="flex flex-wrap gap-x-4">
                    <span className="text-zinc-300">
                      #{idx + 1} UsagePage={c.usagePage} Usage={c.usage}
                    </span>
                    <span>
                      IN:{' '}
                      {c.inputReports.map((r) => `${r.reportId}(${r.byteLength}B)`).join(',') ||
                        '—'}
                    </span>
                    <span>
                      OUT:{' '}
                      {c.outputReports.map((r) => `${r.reportId}(${r.byteLength}B)`).join(',') ||
                        '—'}
                    </span>
                    <span>
                      FEAT:{' '}
                      {c.featureReports.map((r) => `${r.reportId}(${r.byteLength}B)`).join(',') ||
                        '—'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Log Toolbar + Read-Only Bragi Property Scanner */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={scanning}
              onClick={onScanProperties}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#F5E027]/40 bg-[#F5E027]/10 px-3 py-1.5 text-[11px] font-semibold text-[#F5E027] transition hover:bg-[#F5E027] hover:text-[#0B0B0D] disabled:opacity-50"
            >
              <Radar className={`h-3.5 w-3.5 ${scanning ? 'animate-spin' : ''}`} />
              {scanning ? t.scanningProperties : t.scanProperties}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onTogglePause}
                className="inline-flex items-center gap-1 rounded-lg border border-[#23232A] bg-[#0B0B0D] px-2.5 py-1 text-[11px] text-zinc-300 hover:text-white"
              >
                {paused ? <Play className="h-3 w-3 text-[#F5E027]" /> : <Pause className="h-3 w-3" />}
                {paused ? t.resumeLog : t.pauseLog}
              </button>
              <button
                type="button"
                onClick={onClear}
                className="inline-flex items-center gap-1 rounded-lg border border-[#23232A] bg-[#0B0B0D] px-2.5 py-1 text-[11px] text-zinc-300 hover:text-red-300"
              >
                <Trash2 className="h-3 w-3" />
                {t.clearLog}
              </button>
            </div>
          </div>

          {/* Read-Only Property Scan Table */}
          {scanResults.length > 0 && (
            <div className="mb-4 rounded-xl border border-[#23232A] bg-[#0B0B0D] p-3.5">
              <div className="mb-2 text-[11px] font-medium text-zinc-400">
                {t.scanSummary}
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                {scanResults.map((r) => (
                  <div
                    key={r.propId}
                    className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 font-mono text-[11px] ${
                      r.supported
                        ? 'border-emerald-500/30 bg-emerald-500/8 text-zinc-200'
                        : 'border-[#1E1E26] bg-[#101014] text-zinc-500'
                    }`}
                  >
                    <span className="truncate">
                      <span className="text-zinc-500">{formatHex(r.propId)}</span> {r.name}
                    </span>
                    <span
                      className={`shrink-0 text-[10px] font-semibold ${
                        r.supported ? 'text-emerald-300' : 'text-zinc-600'
                      }`}
                    >
                      {r.supported ? r.decoded : 'N/A'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Hex Packet Stream */}
          <div className="nocue-scroll max-h-72 overflow-y-auto rounded-xl border border-[#23232A] bg-[#09090B] p-3 font-mono text-[11px]">
            {logs.length === 0 ? (
              <div className="py-6 text-center text-zinc-600">{t.noPackets}</div>
            ) : (
              <div className="space-y-1">
                {logs.map((entry) => {
                  const dirCls =
                    entry.direction === 'TX'
                      ? 'bg-[#F5E027]/15 text-[#F5E027]'
                      : entry.direction === 'RX'
                        ? 'bg-emerald-500/15 text-emerald-300'
                        : entry.direction === 'ERR'
                          ? 'bg-red-500/15 text-red-300'
                          : 'bg-zinc-800 text-zinc-300';

                  return (
                    <div
                      key={entry.id}
                      className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 border-b border-[#17171D] pb-1 last:border-none"
                    >
                      <span className="text-zinc-600">{entry.timestamp}</span>
                      <span
                        className={`inline-block w-10 rounded px-1 text-center text-[10px] font-semibold ${dirCls}`}
                      >
                        {entry.direction}
                      </span>
                      {entry.reportId !== null && (
                        <span className="text-zinc-500">
                          RID:{formatHex(entry.reportId)}
                        </span>
                      )}
                      <span className="text-zinc-200">{entry.annotation}</span>
                      {entry.status && (
                        <span
                          className={`rounded px-1.5 text-[10px] ${
                            entry.status === 'OK'
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {entry.status}
                        </span>
                      )}
                      {entry.hex && (
                        <span className="w-full pl-14 text-[10px] text-zinc-500 sm:w-auto sm:pl-0">
                          {entry.hex}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
});
