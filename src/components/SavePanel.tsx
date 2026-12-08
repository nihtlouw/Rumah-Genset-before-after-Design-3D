import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock3,
  Copy,
  Download,
  HardDriveDownload,
  History,
  PencilLine,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { DesignsApi, DesignVersion } from '../hooks/useDesigns';
import type { Variant } from '../types';
import { derive, m2 } from '../lib/geometry';
import { DataPill } from './ui';
import { cn } from '../utils/cn';

const timeOf = (value: number) =>
  new Date(value).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

const dateOf = (value: number) =>
  new Date(value).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });

function relative(value: number) {
  const diff = Date.now() - value;
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'baru saja';
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days} hari lalu`;
  return dateOf(value);
}

/* ------------------------------------------------------------------ */
/* Status penyimpanan — versi inline tanpa pill (untuk baris proyek)   */
/* ------------------------------------------------------------------ */
export function InlineSaveStatus({ api }: { api: DesignsApi }) {
  if (api.dirty) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11.5px] text-amber">
        <span className="h-1.5 w-1.5 rounded-full bg-amber" />
        Belum disimpan ke versi
      </span>
    );
  }
  if (api.activeVersion) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11.5px] text-mist">
        <Check size={12} className="text-lime" />
        <span className="max-w-[180px] truncate">Tersimpan · {api.activeVersion.name}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-[11.5px] text-mist-2">
      <span className="h-1.5 w-1.5 rounded-full bg-mist-2" />
      {api.savedAt ? `Draf tersimpan ${timeOf(api.savedAt)}` : 'Draf tersimpan otomatis'}
    </span>
  );
}

export function SaveStatus({ api, compact = false }: { api: DesignsApi; compact?: boolean }) {
  if (api.dirty) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[10px] border border-amber/30 bg-amber/[0.08] px-2.5 py-1.5 text-[11px] text-amber">
        <span className="h-1.5 w-1.5 rounded-full bg-amber" />
        {compact ? 'Belum disimpan' : 'Ada perubahan belum disimpan ke versi'}
      </span>
    );
  }
  if (api.activeVersion) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-mist">
        <Check size={11} className="text-lime" />
        {compact ? 'Tersimpan' : `Tersimpan · ${api.activeVersion.name}`}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] text-mist">
      <HardDriveDownload size={11} />
      {api.savedAt ? `Draf tersimpan ${timeOf(api.savedAt)}` : 'Draf tersimpan otomatis'}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Kartu versi tersimpan                                               */
/* ------------------------------------------------------------------ */
function VersionCard({
  version,
  api,
  onRename,
}: {
  version: DesignVersion;
  api: DesignsApi;
  onRename: (id: string, name: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(version.name);
  const active = api.activeVersionId === version.id;
  const g = derive(version.designs.after);

  useEffect(() => setName(version.name), [version.name]);

  const commit = () => {
    onRename(version.id, name);
    setEditing(false);
  };

  const download = () => {
    const blob = new Blob([JSON.stringify({ name: version.name, designs: version.designs }, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `rumah-genset-${version.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const iconBtn = 'rounded-[10px] p-1.5 text-mist-2 transition hover:bg-white/[0.08] hover:text-white';

  return (
    <div
      className={cn(
        'surface-card p-4 transition',
        active ? 'border-white/25' : 'hover:border-white/[0.16]',
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {editing ? (
            <div className="flex items-center gap-1.5">
              <input
                autoFocus
                value={name}
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') commit();
                  if (event.key === 'Escape') setEditing(false);
                }}
                className="control-field min-w-0 flex-1 px-2.5 py-1.5 text-[12px] text-white"
              />
              <button type="button" onClick={commit} aria-label="Simpan nama" className={iconBtn}>
                <Check size={13} />
              </button>
              <button type="button" onClick={() => setEditing(false)} aria-label="Batal" className={iconBtn}>
                <X size={13} />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <p className="truncate text-[13px] font-medium text-[#e8efe4]">{version.name}</p>
              {active && <DataPill className="border-white/15 bg-white/[0.06] text-[#e8efe4]">Aktif</DataPill>}
            </div>
          )}
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 font-mono-tech text-[11.5px] text-mist-2">
            <Clock3 size={11} /> {relative(version.updatedAt)}
            <span>·</span>
            {g.totalWidth} × {g.depth} cm
            <span>·</span>
            {m2(g.floorArea)}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button type="button" title="Ganti nama" aria-label="Ganti nama versi" onClick={() => setEditing(true)} className={iconBtn}>
            <PencilLine size={13} />
          </button>
          <button type="button" title="Duplikat versi" aria-label="Duplikat versi" onClick={() => api.duplicateVersion(version.id)} className={iconBtn}>
            <Copy size={13} />
          </button>
          <button type="button" title="Unduh versi (JSON)" aria-label="Unduh versi JSON" onClick={download} className={iconBtn}>
            <Download size={13} />
          </button>
          <button
            type="button"
            title="Hapus versi"
            aria-label="Hapus versi"
            onClick={() => {
              if (confirm(`Hapus versi “${version.name}”? Tindakan ini tidak bisa dibatalkan.`)) api.deleteVersion(version.id);
            }}
            className={cn(iconBtn, 'hover:bg-rust/10 hover:text-rust')}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => api.applyVersion(version.id)}
          className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-mist transition hover:border-white/25 hover:text-white"
        >
          <History size={12} /> Muat versi
        </button>
        <button
          type="button"
          onClick={() => api.saveVersion(version.name, version.id)}
          title="Timpa versi ini dengan desain yang sedang terbuka"
          className="inline-flex items-center gap-1.5 rounded-[10px] border border-white/12 px-2.5 py-1.5 text-[11.5px] text-mist transition hover:border-white/25 hover:text-white"
        >
          <Save size={12} /> Timpa isi
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pusat versi, cadangan JSON & reset                                  */
/* ------------------------------------------------------------------ */
export function VersionsPanel({ api, variant = 'after' }: { api: DesignsApi; variant?: Variant }) {
  const [name, setName] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const saveAsNew = () => {
    api.saveVersion(name.trim() || undefined);
    setName('');
  };

  const importFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        api.importProject(String(reader.result));
      } catch (error) {
        alert('File tidak valid: ' + (error as Error).message);
      }
    };
    reader.readAsText(file);
  };

  const exportAll = () => {
    const blob = new Blob([api.exportProject()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'rumah-genset-project.json';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const quietBtn =
    'inline-flex items-center justify-center gap-1.5 rounded-[10px] border border-white/12 px-3 py-2 text-[12px] text-mist transition hover:border-white/25 hover:text-white';

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[340px_minmax(0,1fr)]">
      <div className="surface-card p-4">
        <h3 className="text-[13px] font-semibold text-[#e8efe4]">Simpan versi</h3>
        <div className="mt-2.5 flex items-center gap-2">
          <input
            ref={inputRef}
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && saveAsNew()}
            placeholder={`Versi ${api.versions.length + 1} — mis. Rencana A`}
            aria-label="Nama versi baru"
            className="control-field min-w-0 flex-1 px-3 py-2 text-[12px] text-white placeholder:text-mist-2/70"
          />
          <button
            type="button"
            onClick={saveAsNew}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-[10px] border border-white/20 bg-white/[0.08] px-3 text-[12px] font-medium text-white transition hover:bg-white/[0.14]"
          >
            <Save size={13} /> Simpan
          </button>
        </div>

        {api.activeVersion ? (
          <button
            type="button"
            onClick={() => api.saveVersion(undefined, api.activeVersionId)}
            className={cn(
              'mt-3 flex w-full items-center justify-between gap-2 rounded-[10px] border px-3 py-2 text-left transition',
              api.dirty ? 'border-amber/30 bg-amber/[0.06]' : 'border-white/10 hover:border-white/20',
            )}
          >
            <span className="min-w-0">
              <span className="block truncate text-[12px] text-[#e6ede2]">{api.activeVersion.name}</span>
              <span className={cn('block text-[11px]', api.dirty ? 'text-amber' : 'text-mist-2')}>
                {api.dirty ? 'Klik untuk memperbarui versi aktif' : `Versi aktif · ${timeOf(api.activeVersion.updatedAt)}`}
              </span>
            </span>
            <Save size={13} className={api.dirty ? 'text-amber' : 'text-mist-2'} />
          </button>
        ) : (
          <p className="mt-2 text-[11.5px] text-mist-2">Snapshot BEFORE + AFTER · draf juga tersimpan otomatis.</p>
        )}

        <div className="mt-4 border-t border-white/[0.08] pt-4">
          <h4 className="text-[12px] font-medium text-[#dfe7dd]">Cadangan &amp; reset</h4>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <button type="button" onClick={exportAll} className={quietBtn}>
              <Download size={13} /> Ekspor JSON
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className={quietBtn}>
              <Upload size={13} /> Impor JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(event) => {
                event.target.files?.[0] && importFile(event.target.files[0]);
                event.target.value = '';
              }}
            />
          </div>
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1.5">
            <button
              type="button"
              onClick={() => {
                if (confirm(`Kembalikan desain ${variant.toUpperCase()} ke data survei awal?`)) api.reset(variant);
              }}
              className="inline-flex items-center gap-1 text-[11.5px] text-mist-2 transition hover:text-rust"
            >
              <RotateCcw size={11} /> Reset {variant === 'before' ? 'Before' : 'After'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (confirm('Kembalikan BEFORE & AFTER ke data survei awal? Perubahan yang belum disimpan ke versi akan hilang.')) api.reset();
              }}
              className="inline-flex items-center gap-1 text-[11.5px] text-mist-2 transition hover:text-rust"
            >
              <RotateCcw size={11} /> Reset semua
            </button>
          </div>
        </div>
      </div>

      <div className="min-w-0">
        {api.versions.length > 0 && <p className="mb-3 text-[12px] text-mist-2">{api.versions.length} versi tersimpan</p>}
        {api.versions.length === 0 ? (
          <div className="surface-subtle border-dashed px-5 py-10 text-center">
            <History size={20} className="mx-auto text-mist-2" />
            <p className="mt-3 text-[13px] font-medium text-[#dfe7da]">Belum ada versi tersimpan</p>
            <p className="mx-auto mt-1 max-w-sm text-[12px] leading-relaxed text-mist-2">
              Beri nama di panel kiri lalu pilih <b className="text-[#dfe7da]">Simpan</b>, atau tekan <b className="text-[#dfe7da]">Ctrl/Cmd + S</b>.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {api.versions.map((version) => (
              <VersionCard key={version.id} version={version} api={api} onRename={api.renameVersion} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
