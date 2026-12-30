import { useEffect, useState } from 'react';
import { TRANSLATIONS, type Locale } from '../i18n/translations';
import { AlertTriangle, X } from 'lucide-react';

interface SwModeConfirmModalProps {
  profileName: string;
  locale: Locale;
  onConfirm: (dontShowAgain: boolean) => void;
  onCancel: () => void;
}

export function SwModeConfirmModal({
  profileName,
  locale,
  onConfirm,
  onCancel,
}: SwModeConfirmModalProps) {
  const t = TRANSLATIONS[locale];
  const [dontShowAgain, setDontShowAgain] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onCancel]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sw-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-[#32323D] bg-[#141418] p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#F5E027]/40 bg-[#F5E027]/12 text-[#F5E027]">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <h3
              id="sw-modal-title"
              className="font-display text-base font-semibold text-white"
            >
              {t.swModalTitle}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg p-1 text-zinc-500 transition hover:bg-[#1E1E26] hover:text-zinc-200"
            aria-label={t.swModalCancel}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-xs leading-relaxed text-zinc-300">
          <span className="font-semibold text-[#F5E027]">{profileName}</span>{' '}
          {t.swModalIntro}
        </p>

        <ul className="mt-3.5 space-y-2 rounded-xl border border-[#23232A] bg-[#0B0B0D]/80 p-3.5 text-xs leading-relaxed text-zinc-400">
          <li className="flex gap-2">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F5E027]" />
            <span>{t.swModalBulletTab}</span>
          </li>
          <li className="flex gap-2">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[#F5E027]" />
            <span>{t.swModalBulletMute}</span>
          </li>
          <li className="flex gap-2">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
            <span>{t.swModalBulletReturn}</span>
          </li>
        </ul>

        <label className="mt-4 flex cursor-pointer items-center gap-2 text-xs text-zinc-300 select-none">
          <input
            type="checkbox"
            checked={dontShowAgain}
            onChange={(e) => setDontShowAgain(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#F5E027]"
          />
          <span>{t.swModalDontShow}</span>
        </label>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-[#2A2A34] bg-[#0B0B0D] px-3.5 py-2 text-xs font-semibold text-zinc-300 transition hover:border-zinc-500 hover:text-white"
          >
            {t.swModalCancel}
          </button>
          <button
            type="button"
            onClick={() => onConfirm(dontShowAgain)}
            className="rounded-xl bg-[#F5E027] px-4 py-2 text-xs font-bold text-[#0B0B0D] transition hover:bg-[#FFD200]"
          >
            {t.swModalConfirm}
          </button>
        </div>
      </div>
    </div>
  );
}
