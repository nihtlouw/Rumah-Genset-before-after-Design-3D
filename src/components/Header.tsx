import { useState } from 'react';
import { Box, Database, Eye, FileDown, Menu, PencilRuler, Ruler, X } from 'lucide-react';
import type { WorkspaceId } from '../types';
import { cn } from '../utils/cn';
import { LogoMark } from './ui';

const NAV: { id: WorkspaceId; label: string; short: string; icon: React.ReactNode; keyHint: string }[] = [
  { id: 'plan', label: 'Tata Letak', short: 'Tata Letak', icon: <Ruler size={14} />, keyHint: '1' },
  { id: 'model', label: 'Model 3D', short: '3D', icon: <Box size={14} />, keyHint: '2' },
  { id: 'pdf', label: 'Dokumen PDF', short: 'PDF', icon: <FileDown size={14} />, keyHint: '3' },
  { id: 'data', label: 'Data & Versi', short: 'Data', icon: <Database size={14} />, keyHint: '4' },
];

export default function Header({
  workspace,
  onWorkspace,
  issueCount,
  presentMode,
  onTogglePresent,
}: {
  workspace: WorkspaceId;
  onWorkspace: (id: WorkspaceId) => void;
  issueCount: { errors: number; warns: number };
  presentMode: boolean;
  onTogglePresent: () => void;
}) {
  const [open, setOpen] = useState(false);
  const go = (id: WorkspaceId) => {
    onWorkspace(id);
    setOpen(false);
  };
  const supportsPresent = workspace === 'plan' || workspace === 'model';

  return (
    <header className="no-print sticky top-0 z-50 border-b border-white/[0.08] bg-[#070c0d]/95 backdrop-blur-xl">
      <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => go('plan')}
          className="flex shrink-0 items-center gap-2.5 text-left"
          aria-label="Rumah Genset Studio — ke Tata Letak"
        >
          <LogoMark size="sm" />
          <span className="font-display text-[13px] font-semibold tracking-[0.06em] text-[#f0f4ec]">
            RUMAH GENSET
          </span>
        </button>

        <nav aria-label="Ruang kerja utama" className="hidden items-center gap-0.5 lg:flex">
          {NAV.map((item) => {
            const active = workspace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                aria-current={active ? 'page' : undefined}
                title={`${item.label} (${item.keyHint})`}
                className={cn(
                  'inline-flex items-center gap-2 rounded-[10px] px-3 py-2 text-[12.5px] font-medium transition',
                  active ? 'bg-white/[0.07] text-[#f3f7ef]' : 'text-mist hover:text-white',
                )}
              >
                {item.label}
                {item.id === 'plan' && issueCount.errors > 0 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-rust" title={`${issueCount.errors} error desain`} />
                )}
                {item.id === 'plan' && issueCount.errors === 0 && issueCount.warns > 0 && (
                  <span className="h-1.5 w-1.5 rounded-full bg-amber" title={`${issueCount.warns} perhatian desain`} />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1.5">
          {supportsPresent && (
            <button
              type="button"
              onClick={onTogglePresent}
              aria-pressed={presentMode}
              title="Tampilan tenang untuk presentasi ke klien (P)"
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-2.5 text-[12px] font-medium transition sm:px-3',
                presentMode
                  ? 'border-white/25 bg-white/[0.08] text-white'
                  : 'border-transparent text-mist hover:border-white/10 hover:text-white',
              )}
            >
              {presentMode ? <PencilRuler size={14} /> : <Eye size={14} />}
              <span className="hidden sm:inline">{presentMode ? 'Mode Edit' : 'Presentasi'}</span>
            </button>
          )}
          {workspace !== 'pdf' && (
            <button
              type="button"
              onClick={() => go('pdf')}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-lime px-3.5 text-[12px] font-semibold text-ink transition hover:bg-[#d6ff7f]"
            >
              <FileDown size={14} />
              <span className="hidden sm:inline">Buat PDF</span>
              <span className="sm:hidden">PDF</span>
            </button>
          )}
          <button
            type="button"
            aria-label={open ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-[10px] border border-white/10 text-mist transition hover:text-white lg:hidden"
          >
            {open ? <X size={17} /> : <Menu size={17} />}
          </button>
        </div>
      </div>

      <div
        className={cn(
          'overflow-hidden border-t border-white/[0.06] bg-[#0b1214] transition-[max-height,opacity] duration-200 lg:hidden',
          open ? 'max-h-[360px] opacity-100' : 'max-h-0 opacity-0',
        )}
      >
        <div className="mx-auto grid max-w-[1400px] grid-cols-2 gap-2 px-4 py-3 sm:px-6">
          {NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => go(item.id)}
              className={cn(
                'flex items-center gap-2.5 rounded-[10px] border px-3 py-2.5 text-left text-[13px] font-medium transition',
                workspace === item.id ? 'border-white/25 bg-white/[0.07] text-white' : 'border-white/10 text-mist',
              )}
            >
              <span className="text-mist-2">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      </div>
    </header>
  );
}
