import { memo } from 'react';
import { HEADSET_REGISTRY } from '../devices/registry';
import { formatHex } from '../protocols/base';
import { TRANSLATIONS, type Locale } from '../i18n/translations';
import { CheckCircle2, FlaskConical } from 'lucide-react';

interface CompatibilityTableProps {
  locale: Locale;
}

export const CompatibilityTable = memo(function CompatibilityTable({
  locale,
}: CompatibilityTableProps) {
  const t = TRANSLATIONS[locale];

  return (
    <section className="rounded-2xl border border-[#23232A] bg-[#141418] p-5 sm:p-6">
      <div className="mb-4">
        <h3 className="font-display text-base font-semibold text-white">
          {t.supportedModels}
        </h3>
        <p className="mt-1 text-xs text-zinc-400">{t.supportedModelsDesc}</p>
      </div>

      <div className="nocue-scroll overflow-x-auto">
        <table className="w-full min-w-[540px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[#23232A] text-[10px] uppercase tracking-wider text-zinc-500">
              <th className="py-2 pr-4">{t.tableModel}</th>
              <th className="py-2 pr-4">{t.tablePid}</th>
              <th className="py-2 pr-4">{t.tableMode}</th>
              <th className="py-2 pr-4">{t.tableProtocol}</th>
              <th className="py-2 text-right">{t.tableStatus}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1D1D24]">
            {HEADSET_REGISTRY.map((model) => (
              <tr key={model.id} className="hover:bg-[#191920]">
                <td className="py-2.5 pr-4 font-medium text-zinc-200">{model.name}</td>
                <td className="py-2.5 pr-4 font-mono text-zinc-400">
                  {formatHex(model.pid, 4)}
                </td>
                <td className="py-2.5 pr-4 text-zinc-400">
                  {model.connectionMode === 'wired' ? t.wired : t.wireless}
                </td>
                <td className="py-2.5 pr-4 font-mono text-[11px] text-zinc-500">
                  {model.protocol}
                </td>
                <td className="py-2.5 text-right">
                  {model.status === 'Verified' ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#F5E027]/40 bg-[#F5E027]/12 px-2 py-0.5 text-[10px] font-semibold text-[#F5E027]">
                      <CheckCircle2 className="h-3 w-3" />
                      {t.verified}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-zinc-700 bg-zinc-800/70 px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                      <FlaskConical className="h-3 w-3" />
                      {t.experimental}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
});
