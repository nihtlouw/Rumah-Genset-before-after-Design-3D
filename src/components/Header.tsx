import { useState } from 'react';
import { Box, Check, Database, FileDown, Menu, Ruler, Save, X } from 'lucide-react';
import type { DesignsApi } from '../hooks/useDesigns';
import type { Variant, WorkspaceId } from '../types';
import { cn } from '../utils/cn';
import { LogoMark, ModeSwitch } from './ui';

const NAV: { id: WorkspaceId; label: string; short: string; icon: React.ReactNode; keyHint: string }[] = [
  { id: 'plan', label: 'Tata Letak', short: 'Tata Letak', icon: <Ruler size={14} />, keyHint: '1' },
  { id: 'model', label: 'Model 3D', short: '3D', icon: <Box size={14} />, keyHint: '2' },
  { id: 'pdf', label: 'Dokumen PDF', short: 'PDF', icon: <FileDown size={14} />, keyHint: '3' },
  { id: 'data', label: 'Data & Versi', short: 'Data', icon: <Database size={14} />, keyHint: '4' },
];

export default function Header({
  workspace,
  onWorkspace,
  mode,
  onMode,
  api,
  issueCount,
}: {
  workspace: WorkspaceId;
  onWorkspace: (id: WorkspaceId) => void;
  mode: Variant;
  onMode: (mode: Variant) => void;
  api: DesignsApi;
  issueCount: { errors: number; warns: number };
}) {
  const [open, setOpen] = useState(false);
  const go = (id: WorkspaceId) => {
    onWorkspace(id);
    setOpen(false);
  };

  const statusDot = api.dirty ? 'bg-amber' : api.activeVersion ? 'bg-lime' : 'bg-mist-2';
  const statusTitle = api.dirty
    ? 'Ada perubahan belum disimpan ke versi'
    : api.activeVersion
      ? `Tersimpan di versi "${api.activeVersion.name}"`
      : 'Draf tersimpan otomatis di browser';

  return (
    <header className="no-print sticky top-0 z-50 border-b border-white/[0.08] bg-[#070c0d]/92 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-[1480px] items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <button
          type="button"
          onClick={() => go('plan')}
          className="flex min-w-0 shrink-0 items-center gap-2.5 text-left"
          aria-label="Kembali ke Tata Letak"
        >
          <LogoMark />
          <span className="min-w-0">
            <span className="block truncate font-display text-[13px] font-semibold leading-none tracking-[0.06em] text-[#f0f4ec]">
              RUMAH GENSET
            </span>
            <span className="mt-1 block max-w-[150px] truncate font-mono-tech text-[9px] uppercase leading-none tracking-[0.12em] text-mist-2 sm:max-w-[210px]">
              {api.projectMeta.projectName}
            </span>
          </span>
        </button>

        <nav aria-label="Ruang kerja utama" className="hidden items-center gap-1 rounded-xl border border-white/[0.07] bg-black/25 p-1 lg:flex">
          {NAV.map((item) => {
            const active = workspace === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                aria-current={active ? 'page' : undefined}
                title={`${item.label} (tekan ${item.keyHint})`}
                className={cn(
                  'relative inline-flex items-center gap-2 rounded-lg px-3 py-2 text-[12px] font-medium transition',
                  active ? 'bg-white/[0.09] text-[#f3f7ef] shadow-sm' : 'text-mist hover:bg-white/[0.04] hover:text-white',
                )}
              >
                <span className={active ? 'text-lime' : 'text-mist-2'}>{item.icon}</span>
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

        <div className="flex shrink-0 items-center gap-2">
          <div className="hidden xl:block">
            <ModeSwitch mode={mode} onChange={onMode} compact />
          </div>
          <button
            type="button"
            onClick={() => api.saveVersion(undefined, api.activeVersionId)}
            title={`${statusTitle} · Ctrl/Cmd + S`}
            className="hidden h-9 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-[12px] font-medium text-mist transition hover:border-white/25 hover:text-white sm:inline-flex"
          >
            <Save size={14} />
            <span className="hidden md:inline">{api.activeVersion ? 'Perbarui' : 'Simpan'}</span>
            <span className={cn('h-1.5 w-1.5 rounded-full', statusDot)} />
          </button>
          {workspace !== 'pdf' && (
            <button
              type="button"
              onClick={() => go('pdf')}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-lime px-3 text-[12px] font-semibold text-ink transition hover:bg-[#d6ff7f] sm:px-3.5"
            >
              <FileDown size={14} />
              <span className="hidden sm:inline">Buat PDF</span>
              <span className="sm:hidden">PDF</span>
            </button>
          )}
          {workspace === 'pdf' && (
            <span className="hidden items-center gap-1.5 rounded-xl border border-lime/25 bg-lime/[0.07] px-3 py-1.5 text-[11px] text-lime sm:inline-flex">
              <Check size={12} /> Mode dokumen
            </span>
          )}
          <button
            type="button"
            aria-label={open ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={open}
            onClick={() => setOpen((value) => !value)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 text-mist transition hover:border-lime/40 hover:text-lime lg:hidden"
          >
            {open ? <X size={17} /> : <Menu size={17} />}
          </button>
        </div>
      </div>

      {/* menu mobile / tablet */}
      <div
        className={cn(
          'overflow-hidden border-t border-white/[0.06] bg-[#0a1012] transition-[max-height,opacity] duration-200 lg:hidden',
          open ? 'max-h-[520px] opacity-100' : 'max-h-0 opacity-0',
        )}
      >
        <div className="mx-auto max-w-[1480px] px-4 py-3 sm:px-6">
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-black/25 px-3 py-2">
            <span className="text-[12px] text-mist">Skenario aktif</span>
            <ModeSwitch mode={mode} onChange={onMode} compact />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {NAV.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.id)}
                className={cn(
                  'flex items-center gap-2.5 rounded-xl border px-3 py-3 text-left text-[13px] font-medium transition',
                  workspace === item.id ? 'border-lime/35 bg-lime/10 text-lime' : 'border-white/10 text-mist',
                )}
              >
                {item.icon}
                {item.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              api.saveVersion(undefined, api.activeVersionId);
              setOpen(false);
            }}
            className="mt-2 flex w-full items-center justify-between rounded-xl border border-white/10 px-3 py-2.5 text-[12px] text-mist"
          >
            <span className="inline-flex items-center gap-2">
              <Save size={14} /> {api.activeVersion ? `Perbarui "${api.activeVersion.name}"` : 'Simpan sebagai versi'}
            </span>
            <span className={cn('h-2 w-2 rounded-full', statusDot)} />
          </button>
        </div>
      </div>
    </header>
  );
}
