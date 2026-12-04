import { ShieldCheck } from 'lucide-react';
import { checkDesign, summarizeChecks } from '../lib/checks';
import type { Design } from '../types';
import { CheckLine } from './ui';
import { cn } from '../utils/cn';

export { checkDesign } from '../lib/checks';
export type { CheckItem } from '../lib/checks';

export function DesignChecks({
  design,
  variant,
  onSelect,
  filter = 'all',
}: {
  design: Design;
  variant: string;
  onSelect?: (id: string) => void;
  filter?: 'all' | 'issues';
}) {
  const all = checkDesign(design);
  const { errors, warns, issues } = summarizeChecks(all);
  const items = filter === 'issues' ? issues : all;

  return (
    <div className="flex h-full flex-col rounded-2xl border border-white/10 bg-[#0d1517]">
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.08] px-4 py-3.5">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-mist">
          <ShieldCheck size={14} />
        </span>
        <div>
          <p className="text-[12.5px] font-medium text-[#e5ece1]">Pemeriksaan desain</p>
          <p className="font-mono-tech text-[11px] uppercase tracking-[0.08em] text-mist-2">Skenario {variant}</p>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <span
            className={cn(
              'rounded-full border px-2 py-0.5 font-mono-tech text-[11.5px]',
              errors ? 'border-rust/40 bg-rust/10 text-rust' : 'border-white/10 text-mist-2',
            )}
          >
            {errors} error
          </span>
          <span
            className={cn(
              'rounded-full border px-2 py-0.5 font-mono-tech text-[11.5px]',
              warns ? 'border-amber/40 bg-amber/10 text-amber' : 'border-white/10 text-mist-2',
            )}
          >
            {warns} perhatian
          </span>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-4 py-2">
        {items.map((item, index) => (
          <div key={`${item.code}-${index}`} className="group border-b border-white/[0.05] last:border-b-0">
            <div className="flex items-start justify-between gap-2 pt-1.5">
              <span className="font-mono-tech text-[11px] uppercase tracking-[0.06em] text-mist-2">
                {item.code} · {item.category}
              </span>
              {item.elementId && onSelect && (
                <button
                  type="button"
                  onClick={() => onSelect(item.elementId!)}
                  className="shrink-0 font-mono-tech text-[11px] text-lime opacity-70 transition hover:underline group-hover:opacity-100"
                >
                  pilih elemen →
                </button>
              )}
            </div>
            <CheckLine state={item.level}>{item.text}</CheckLine>
          </div>
        ))}
        {items.length === 0 && (
          <p className="py-6 text-center text-[12px] text-mist">Tidak ada error maupun peringatan pada skenario ini.</p>
        )}
      </div>
      <p className="border-t border-white/[0.07] px-4 py-2.5 text-[10.5px] leading-snug text-mist-2">
        Acuan konsep awal. Verifikasi manual genset, kajian K3/HSE, dan ukuran lapangan tetap diperlukan sebelum pelaksanaan.
      </p>
    </div>
  );
}
