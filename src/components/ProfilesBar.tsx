import { memo, useRef, useState } from 'react';
import {
  BUILTIN_PROFILES,
  MAX_CUSTOM_PROFILES,
  MAX_IMPORT_FILE_BYTES,
  profileRequiresSoftwareMode,
  safeJsonParse,
  sanitizeProfile,
  type HeadsetProfile,
} from '../utils/profiles';
import { TRANSLATIONS, type Locale } from '../i18n/translations';
import {
  BellRing,
  Bookmark,
  Download,
  Pin,
  Plus,
  Rocket,
  Trash2,
  Upload,
} from 'lucide-react';

interface ProfilesBarProps {
  customProfiles: HeadsetProfile[];
  activeProfileId: string | null;
  autoApplyProfileId: string | null;
  disabled: boolean;
  hideSwModeWarning: boolean;
  locale: Locale;
  onApplyProfile: (profile: HeadsetProfile) => void;
  onToggleAutoApplyProfile: (profile: HeadsetProfile) => void;
  onSaveCurrentProfile: (name: string) => void;
  onDeleteProfile: (id: string) => void;
  onImportProfiles: (profiles: HeadsetProfile[]) => void;
  onImportError?: () => void;
  onResetWarnings?: () => void;
}

export const ProfilesBar = memo(function ProfilesBar({
  customProfiles,
  activeProfileId,
  autoApplyProfileId,
  disabled,
  hideSwModeWarning,
  locale,
  onApplyProfile,
  onToggleAutoApplyProfile,
  onSaveCurrentProfile,
  onDeleteProfile,
  onImportProfiles,
  onImportError,
  onResetWarnings,
}: ProfilesBarProps) {
  const t = TRANSLATIONS[locale];
  const [adding, setAdding] = useState(false);
  const [showStartupGuide, setShowStartupGuide] = useState(false);
  const [newName, setNewName] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const builtInLabel = (p: HeadsetProfile): string => {
    switch (p.id) {
      case 'builtin-gaming':
        return t.profileBuiltInGaming;
      case 'builtin-stealth':
        return t.profileBuiltInStealth;
      case 'builtin-battery':
        return t.profileBuiltInBattery;
      case 'builtin-night':
        return t.profileBuiltInNight;
      default:
        return p.name;
    }
  };

  const allProfiles = [...BUILTIN_PROFILES, ...customProfiles];

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    onSaveCurrentProfile(trimmed);
    setNewName('');
    setAdding(false);
  };

  const handleExport = () => {
    const data = JSON.stringify({ version: 1, profiles: customProfiles }, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nocue-audio-profiles.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.size === 0 || file.size > MAX_IMPORT_FILE_BYTES) {
        onImportError?.();
        return;
      }
      const text = await file.text();
      const parsed = safeJsonParse(text) as { profiles?: unknown[] } | unknown[];
      const rawList = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray(parsed.profiles)
          ? parsed.profiles
          : null;

      if (!rawList) {
        onImportError?.();
        return;
      }

      const usedIds = new Set<string>(customProfiles.map((p) => p.id));
      const sanitized: HeadsetProfile[] = [];
      const scanLimit = Math.min(rawList.length, MAX_CUSTOM_PROFILES * 4);
      for (let i = 0; i < scanLimit && sanitized.length < MAX_CUSTOM_PROFILES; i++) {
        const clean = sanitizeProfile(rawList[i], usedIds);
        if (clean) sanitized.push(clean);
      }

      if (sanitized.length > 0) {
        onImportProfiles(sanitized);
      } else {
        onImportError?.();
      }
    } catch {
      onImportError?.();
    } finally {
      e.target.value = '';
    }
  };

  return (
    <section className="rounded-2xl border border-[#23232A] bg-[#141418] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bookmark className="h-4 w-4 text-[#F5E027]" />
          <h3 className="font-display text-sm font-semibold text-white">
            {t.profilesTitle}
          </h3>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowStartupGuide((v) => !v)}
            aria-expanded={showStartupGuide}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium transition ${
              showStartupGuide || autoApplyProfileId
                ? 'border-[#F5E027]/40 bg-[#F5E027]/10 text-[#F5E027]'
                : 'border-[#23232A] bg-[#0B0B0D] text-zinc-400 hover:border-zinc-600 hover:text-white'
            }`}
            title={t.pwaStartupTitle}
          >
            <Rocket className="h-3 w-3" />
            <span className="hidden sm:inline">{t.pwaStartupBtn}</span>
          </button>

          {hideSwModeWarning && onResetWarnings && (
            <button
              type="button"
              onClick={onResetWarnings}
              className="inline-flex items-center gap-1 rounded-lg border border-[#23232A] bg-[#0B0B0D] px-2 py-1 text-[11px] text-zinc-400 transition hover:border-[#F5E027]/40 hover:text-[#F5E027]"
              title={t.resetWarnings}
            >
              <BellRing className="h-3 w-3" />
              <span className="hidden sm:inline">{t.resetWarnings}</span>
            </button>
          )}

          <button
            type="button"
            disabled={disabled}
            onClick={() => setAdding((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-[#23232A] bg-[#0B0B0D] px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-[#F5E027]/50 hover:text-[#F5E027] disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
            {t.saveProfile}
          </button>

          {customProfiles.length > 0 && (
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1 rounded-lg border border-[#23232A] bg-[#0B0B0D] px-2 py-1 text-[11px] text-zinc-400 hover:text-white"
              title={t.exportProfiles}
              aria-label={t.exportProfiles}
            >
              <Download className="h-3 w-3" />
            </button>
          )}

          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg border border-[#23232A] bg-[#0B0B0D] px-2 py-1 text-[11px] text-zinc-400 hover:text-white"
            title={t.importProfiles}
            aria-label={t.importProfiles}
          >
            <Upload className="h-3 w-3" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
      </div>

      {adding && (
        <form onSubmit={handleCreate} className="mt-3 flex gap-2">
          <input
            type="text"
            maxLength={24}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder={t.profileNamePlaceholder}
            autoFocus
            className="flex-1 rounded-lg border border-[#32323D] bg-[#0B0B0D] px-3 py-1.5 text-xs text-white placeholder-zinc-500 outline-none focus:border-[#F5E027]"
          />
          <button
            type="submit"
            className="rounded-lg bg-[#F5E027] px-3 py-1.5 text-xs font-bold text-[#0B0B0D] hover:bg-[#FFD200]"
          >
            {t.saveProfile}
          </button>
        </form>
      )}

      {showStartupGuide && (
        <div className="mt-3 rounded-xl border border-[#F5E027]/30 bg-[#0B0B0D]/90 p-3.5 text-xs text-zinc-300">
          <div className="flex items-center gap-1.5 font-display text-xs font-semibold text-white">
            <Rocket className="h-3.5 w-3.5 text-[#F5E027]" />
            {t.pwaStartupTitle}
          </div>
          <p className="mt-1.5 text-[11px] leading-relaxed text-zinc-400">
            {t.pwaStartupDesc}
          </p>
          <ol className="mt-2 list-decimal space-y-1 pl-4 text-[11px] leading-relaxed text-zinc-300">
            <li>{t.pwaStartupStep1}</li>
            <li>{t.pwaStartupStep2}</li>
            <li className="text-zinc-400">{t.pwaStartupStep3}</li>
          </ol>
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        {allProfiles.map((p) => {
          const isActive = activeProfileId === p.id;
          const isPinned = autoApplyProfileId === p.id;
          const isSw = profileRequiresSoftwareMode(p);
          const displayName = p.builtIn ? builtInLabel(p) : p.name;
          const dotColor =
            p.rgbPreset === 'off'
              ? p.operatingMode === 'hardware'
                ? '#22C55E'
                : '#3A3A48'
              : p.rgbPreset === 'spectrum'
                ? 'conic-gradient(#ef4444, #f5e027, #22c55e, #00e5ff, #a855f7, #ef4444)'
                : p.rgbPreset === 'custom' && p.customColors && p.customColors.length >= 2
                  ? `linear-gradient(135deg, ${p.customColors.map((c) => `rgb(${c.r}, ${c.g}, ${c.b})`).join(', ')})`
                  : p.rgbPreset === 'dual' && p.secondaryColor
                    ? `linear-gradient(135deg, rgb(${p.logoColor.r}, ${p.logoColor.g}, ${p.logoColor.b}), rgb(${p.secondaryColor.r}, ${p.secondaryColor.g}, ${p.secondaryColor.b}))`
                    : `rgb(${p.logoColor.r}, ${p.logoColor.g}, ${p.logoColor.b})`;

          return (
            <div
              key={p.id}
              className={`group inline-flex items-center rounded-xl border transition ${
                isActive
                  ? 'border-[#F5E027] bg-[#F5E027]/12'
                  : isPinned
                    ? 'border-[#F5E027]/40 bg-[#0B0B0D]/90'
                    : 'border-[#23232A] bg-[#0B0B0D]/80 hover:border-zinc-600'
              }`}
            >
              <button
                type="button"
                disabled={disabled}
                onClick={() => onApplyProfile({ ...p, name: displayName })}
                className="flex items-center gap-2 py-1.5 pr-1.5 pl-3 text-xs font-medium text-zinc-200 disabled:opacity-40"
              >
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full ring-1 ring-white/20"
                  style={{ background: dotColor }}
                />
                <span>{displayName}</span>
                <span className="font-mono text-[10px] text-zinc-500">
                  {p.brightness}% · {p.sleepMinutes === 0 ? 'OFF' : `${p.sleepMinutes}m`}
                </span>
                <span
                  className={`rounded px-1 py-0.2 font-mono text-[9px] font-semibold ${
                    isSw
                      ? 'bg-[#F5E027]/12 text-[#F5E027]'
                      : 'bg-emerald-500/12 text-emerald-400'
                  }`}
                >
                  {isSw ? 'SW' : 'HW'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onToggleAutoApplyProfile({ ...p, name: displayName })}
                className={`px-1.5 py-1.5 transition ${
                  isPinned
                    ? 'text-[#F5E027]'
                    : 'text-zinc-600 hover:text-zinc-300'
                }`}
                title={isPinned ? t.unpinAutoApply : t.pinAutoApply}
                aria-label={`${isPinned ? t.unpinAutoApply : t.pinAutoApply}: ${displayName}`}
                aria-pressed={isPinned}
              >
                <Pin className={`h-3 w-3 ${isPinned ? 'fill-current' : ''}`} />
              </button>
              {!p.builtIn && (
                <button
                  type="button"
                  onClick={() => onDeleteProfile(p.id)}
                  className="pr-2 text-zinc-600 transition hover:text-red-400"
                  title={t.deleteProfile}
                  aria-label={`${t.deleteProfile}: ${p.name}`}
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
});
