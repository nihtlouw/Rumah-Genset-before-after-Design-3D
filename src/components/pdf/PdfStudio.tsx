import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Download,
  FileText,
  Info,
  Loader2,
  Maximize,
  Minus,
  Plus,
  Printer,
  ShieldAlert,
} from 'lucide-react';
import type { DesignsApi } from '../../hooks/useDesigns';
import type { DocumentStatus, PaperSize, ScaleOption, SheetId } from '../../types';
import { checkDesign, summarizeChecks } from '../../lib/checks';
import { downloadTechnicalPdf } from '../../lib/technical/generatePdf';
import { getEnabledSheets, SHEET_CATALOG } from '../../lib/technical/sheetModel';
import { printTechnicalSheets } from '../../lib/printSheets';
import { TechnicalSheetSvg } from './TechnicalSheetSvg';
import { HelpPopover, Segmented } from '../ui';
import { cn } from '../../utils/cn';

const INPUT = 'control-field w-full px-2.5 py-2 text-[12px] text-[#edf2ea] placeholder:text-mist-2/60';

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  maxLength?: number;
}) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-[11px] font-medium text-mist">{label}</span>
      <input
        type={type}
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={INPUT}
      />
    </label>
  );
}

function MiniSwitch({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex items-center justify-between gap-2 rounded-[10px] border border-white/[0.08] px-2.5 py-2 text-[11.5px] text-mist transition hover:text-white"
    >
      <span>{label}</span>
      <span
        className={cn(
          'relative inline-flex h-3.5 w-6 shrink-0 items-center rounded-full transition',
          checked ? 'bg-white/80' : 'bg-white/15',
        )}
      >
        <span
          className={cn(
            'absolute h-2.5 w-2.5 rounded-full transition-all',
            checked ? 'left-[12px] bg-ink' : 'left-[2px] bg-mist',
          )}
        />
      </span>
    </button>
  );
}

export function PdfStudio({
  api,
  focusSheet,
}: {
  api: DesignsApi;
  focusSheet?: SheetId | null;
}) {
  const { projectMeta: meta, updateProjectMeta, pdfSettings: settings, updatePdfSettings } = api;
  const design = api.designs[settings.variant];
  const checks = useMemo(() => checkDesign(design), [design]);
  const { errors, warns } = summarizeChecks(checks);
  const enabled = useMemo(() => getEnabledSheets(settings), [settings]);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [exporting, setExporting] = useState(false);
  const [exportedName, setExportedName] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [approvalsOpen, setApprovalsOpen] = useState(
    () => Boolean(meta.preparedBy.trim() || meta.checkedBy.trim() || meta.approvedBy.trim()),
  );

  useEffect(() => {
    if (!focusSheet) return;
    if (!settings.sheets[focusSheet]) {
      updatePdfSettings({ sheets: { [focusSheet]: true } });
    }
    const idx = enabled.findIndex((s) => s.id === focusSheet);
    if (idx >= 0) setPreviewIndex(idx);
  }, [focusSheet]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (previewIndex >= enabled.length) setPreviewIndex(Math.max(0, enabled.length - 1));
  }, [enabled.length, previewIndex]);

  useEffect(() => {
    if (errors > 0 && meta.status === 'Disetujui Lapangan') {
      updateProjectMeta({ status: 'Review Internal' });
    }
  }, [errors, meta.status, updateProjectMeta]);

  const activeSheet = enabled[previewIndex] ?? null;
  const metaIncomplete =
    !meta.company.trim() || meta.company === 'Nama Perusahaan' || !meta.projectName.trim();
  const approvalCount = [meta.preparedBy, meta.checkedBy, meta.approvedBy].filter((v) => v.trim()).length;

  const adjustedNotice =
    settings.paperSize === 'A4' && settings.scale === '1:50'
      ? 'Skala 1:50 tidak muat di A4 — denah otomatis memakai 1:75.'
      : null;

  const setPreset = (preset: 'k3' | 'all') => {
    const next = { ...settings.sheets };
    SHEET_CATALOG.forEach((s) => {
      next[s.id] = preset === 'all' ? true : !!s.recommended;
    });
    updatePdfSettings({ sheets: next });
  };

  const handleDownload = () => {
    if (!enabled.length || exporting) return;
    setExporting(true);
    setExportError(null);
    window.setTimeout(() => {
      try {
        const result = downloadTechnicalPdf(design, meta, settings);
        setExportedName(result.filename);
      } catch (err) {
        setExportError((err as Error).message || 'Gagal membuat PDF.');
      } finally {
        setExporting(false);
      }
    }, 40);
  };

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
      {/* ================= PENGATURAN (2 kartu + aksi) ================= */}
      <div className="flex min-w-0 flex-col gap-4">
        <section className="surface-card p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-[#e8efe4]">Kop Dokumen</h3>
            {metaIncomplete && <span className="text-[11px] text-amber">Lengkapi kop</span>}
          </div>
          <div className="space-y-2.5">
            <Field label="Perusahaan" value={meta.company} onChange={(v) => updateProjectMeta({ company: v })} placeholder="PT Nama Perusahaan" maxLength={60} />
            <Field label="Proyek / gedung" value={meta.projectName} onChange={(v) => updateProjectMeta({ projectName: v })} maxLength={70} />
            <div className="grid grid-cols-[1fr_72px] gap-2.5">
              <Field label="No. dokumen" value={meta.documentNo} onChange={(v) => updateProjectMeta({ documentNo: v })} placeholder="RG-GDGG-001" maxLength={30} />
              <Field label="Revisi" value={meta.revision} onChange={(v) => updateProjectMeta({ revision: v })} placeholder="00" maxLength={6} />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Lokasi" value={meta.location} onChange={(v) => updateProjectMeta({ location: v })} maxLength={40} />
              <Field label="Tanggal" type="date" value={meta.date} onChange={(v) => updateProjectMeta({ date: v })} />
            </div>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-mist">Status penerbitan</span>
              <select
                value={errors > 0 && meta.status === 'Disetujui Lapangan' ? 'Review Internal' : meta.status}
                onChange={(e) => updateProjectMeta({ status: e.target.value as DocumentStatus })}
                className={INPUT}
              >
                <option value="Draf Konsep" className="bg-control">Draf Konsep</option>
                <option value="Review Internal" className="bg-control">Review Internal</option>
                <option value="Disetujui Lapangan" disabled={errors > 0} className="bg-control">
                  Disetujui Lapangan {errors > 0 ? '(terkunci: ada error)' : ''}
                </option>
              </select>
            </label>

            <div className="border-t border-white/[0.08] pt-2">
              <button
                type="button"
                aria-expanded={approvalsOpen}
                onClick={() => setApprovalsOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-2 py-1 text-left text-[12px] text-mist transition hover:text-white"
              >
                <span>Pengesahan {approvalCount > 0 ? `(${approvalCount}/3 terisi)` : '(opsional)'}</span>
                <ChevronDown size={14} className={cn('transition-transform', approvalsOpen && 'rotate-180')} />
              </button>
              {approvalsOpen && (
                <div className="mt-2 grid gap-2.5 sm:grid-cols-3 xl:grid-cols-1">
                  <Field label="Disusun" value={meta.preparedBy} onChange={(v) => updateProjectMeta({ preparedBy: v })} placeholder="Drafter" maxLength={28} />
                  <Field label="Diperiksa" value={meta.checkedBy} onChange={(v) => updateProjectMeta({ checkedBy: v })} placeholder="Checker" maxLength={28} />
                  <Field label="Disetujui" value={meta.approvedBy} onChange={(v) => updateProjectMeta({ approvedBy: v })} placeholder="Manajer / K3" maxLength={28} />
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="surface-card p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-[#e8efe4]">Format &amp; Lembar</h3>
            <HelpPopover
              title="Skala & lembar PDF"
              items={[
                'Skala Otomatis memilih skala ISO terbesar yang muat (A4: denah 1:75; A3: denah 1:50).',
                'Arahkan kursor ke nama lembar untuk melihat isi tiap lembar.',
                'Unduhan PDF dan pratinjau memakai mesin vektor yang sama.',
              ]}
            />
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="text-mist">Skenario</span>
              <span className="font-medium text-[#e5ece1]">
                {settings.variant === 'after' ? 'Rencana (After)' : 'Existing (Before)'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-mist">Kertas</span>
              <Segmented<PaperSize>
                value={settings.paperSize}
                onChange={(v) => updatePdfSettings({ paperSize: v })}
                options={[
                  { value: 'A4', label: 'A4' },
                  { value: 'A3', label: 'A3' },
                ]}
                size="sm"
              />
            </div>
            <label className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-mist">Skala</span>
              <select
                value={settings.scale}
                onChange={(e) => updatePdfSettings({ scale: e.target.value as ScaleOption })}
                className="control-field w-[172px] px-2.5 py-1.5 text-[12px] text-white"
              >
                <option value="fit" className="bg-control">Otomatis (ISO)</option>
                <option value="1:50" className="bg-control">1 : 50</option>
                <option value="1:75" className="bg-control">1 : 75</option>
                <option value="1:100" className="bg-control">1 : 100</option>
              </select>
            </label>
            {adjustedNotice && (
              <p className="flex items-start gap-1.5 rounded-[10px] border border-amber/25 bg-amber/[0.06] px-2.5 py-2 text-[11px] text-amber">
                <Info size={12} className="mt-0.5 shrink-0" /> {adjustedNotice}
              </p>
            )}
          </div>

          <div className="mt-3 border-t border-white/[0.08] pt-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="text-[12px] text-mist">Lembar ({enabled.length})</span>
              <span className="flex items-center gap-2.5 text-[11.5px]">
                <button type="button" onClick={() => setPreset('k3')} className="text-[#dfe7da] hover:underline">Paket K3</button>
                <span className="text-mist-2">·</span>
                <button type="button" onClick={() => setPreset('all')} className="text-mist hover:text-white">Semua</button>
              </span>
            </div>
            <div className="divide-y divide-white/[0.06] rounded-[10px] border border-white/[0.08]">
              {SHEET_CATALOG.map((sheet) => (
                <label
                  key={sheet.id}
                  title={sheet.description}
                  className="flex cursor-pointer items-center gap-2.5 px-2.5 py-2 transition hover:bg-white/[0.03]"
                >
                  <input
                    type="checkbox"
                    checked={settings.sheets[sheet.id]}
                    onChange={(e) => updatePdfSettings({ sheets: { [sheet.id]: e.target.checked } })}
                    className="h-3.5 w-3.5 shrink-0 accent-[#c6f75c]"
                  />
                  <span className="w-11 shrink-0 font-mono-tech text-[11px] font-semibold text-mist">{sheet.code}</span>
                  <span className="truncate text-[12px] text-[#e5ece1]">{sheet.shortTitle}</span>
                </label>
              ))}
            </div>
            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <MiniSwitch label="Dimensi" checked={settings.showDimensions} onChange={(v) => updatePdfSettings({ showDimensions: v })} />
              <MiniSwitch label="Hitam-putih" checked={settings.monochrome} onChange={(v) => updatePdfSettings({ monochrome: v })} />
            </div>
          </div>
        </section>

        <div className="surface-card p-3 xl:sticky xl:bottom-3">
          <p className={cn('mb-2.5 flex items-center gap-1.5 text-[11.5px]', errors > 0 ? 'text-rust' : warns > 0 ? 'text-amber' : 'text-mist')}>
            {errors > 0 ? (
              <><ShieldAlert size={13} className="shrink-0" /> {errors} error — PDF berstempel PERLU PERBAIKAN</>
            ) : warns > 0 ? (
              <><AlertTriangle size={13} className="shrink-0" /> {warns} perhatian tercatat otomatis di lembar R-01</>
            ) : (
              <><CheckCircle2 size={13} className="shrink-0 text-lime" /> Parameter konsep terpenuhi</>
            )}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!enabled.length || exporting}
              className="inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-[10px] bg-lime px-4 py-2 text-[12.5px] font-semibold text-ink transition hover:bg-[#d6ff7f] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {exporting ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}
              {exporting ? 'Membuat PDF…' : `Unduh PDF (${enabled.length})`}
            </button>
            <button
              type="button"
              onClick={printTechnicalSheets}
              disabled={!enabled.length}
              title="Cetak lewat dialog browser"
              aria-label="Cetak lewat dialog browser"
              className="inline-flex min-h-10 w-10 items-center justify-center rounded-[10px] border border-white/15 text-mist transition hover:border-white/30 hover:text-white disabled:opacity-40"
            >
              <Printer size={15} />
            </button>
          </div>
          {!enabled.length && <p className="mt-2 text-[11px] text-amber">Pilih minimal 1 lembar.</p>}
          {exportedName && (
            <p className="mt-2 truncate text-[11px] text-lime" role="status" title={exportedName}>
              Tersimpan: {exportedName}
            </p>
          )}
          {exportError && <p className="mt-2 text-[11px] text-rust">{exportError}</p>}
        </div>
      </div>

      {/* ================= PRATINJAU ================= */}
      <div className="surface-card min-w-0 overflow-hidden">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <FileText size={14} className="shrink-0 text-mist-2" />
            <p className="truncate text-[13px] font-medium text-[#e8efe4]">
              {activeSheet ? `${activeSheet.code} · ${activeSheet.shortTitle}` : 'Pratinjau lembar'}
            </p>
          </div>
          <div className="hidden items-center rounded-[10px] border border-white/10 p-0.5 sm:inline-flex">
            <button
              type="button"
              aria-label="Perkecil pratinjau"
              onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.2).toFixed(1))))}
              className="rounded-[10px] p-1.5 text-mist hover:text-white"
            >
              <Minus size={14} />
            </button>
            <span className="w-11 text-center font-mono-tech text-[11px] text-mist">{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              aria-label="Perbesar pratinjau"
              onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(1))))}
              className="rounded-[10px] p-1.5 text-mist hover:text-white"
            >
              <Plus size={14} />
            </button>
            <button
              type="button"
              title="Muat lebar layar"
              aria-label="Muat lebar layar"
              onClick={() => setZoom(1)}
              className={cn('rounded-[10px] p-1.5', zoom === 1 ? 'text-white' : 'text-mist hover:text-white')}
            >
              <Maximize size={13} />
            </button>
          </div>
        </div>

        {enabled.length > 1 && (
          <div role="tablist" aria-label="Pilih lembar pratinjau" className="no-scrollbar flex gap-1.5 overflow-x-auto border-b border-white/[0.06] px-3 py-2">
            {enabled.map((sheet, i) => (
              <button
                key={sheet.id}
                type="button"
                role="tab"
                aria-selected={i === previewIndex}
                onClick={() => setPreviewIndex(i)}
                className={cn(
                  'shrink-0 rounded-[10px] px-2.5 py-1.5 text-[11.5px] transition',
                  i === previewIndex ? 'bg-white/[0.1] font-medium text-white' : 'text-mist-2 hover:text-white',
                )}
              >
                <span className="font-mono-tech">{sheet.code}</span>
                <span className="hidden md:inline"> · {sheet.shortTitle}</span>
              </button>
            ))}
          </div>
        )}

        <div className="max-h-[820px] overflow-auto bg-surface-2 p-4 sm:p-6">
          {activeSheet ? (
            <div
              className="mx-auto bg-white shadow-[0_20px_60px_-25px_rgba(0,0,0,0.95)] ring-1 ring-white/10 transition-[width] duration-200"
              style={{ width: `${Math.round(zoom * 100)}%`, minWidth: '280px' }}
            >
              <TechnicalSheetSvg
                design={design}
                meta={meta}
                settings={settings}
                sheetId={activeSheet.id}
                index={previewIndex + 1}
                total={enabled.length}
                className="block h-auto w-full"
              />
            </div>
          ) : (
            <div className="flex min-h-[360px] flex-col items-center justify-center px-6 text-center">
              <FileText size={26} className="text-mist-2" />
              <p className="mt-3 text-[13px] font-medium text-[#dfe7da]">Belum ada lembar dipilih</p>
              <button
                type="button"
                onClick={() => setPreset('k3')}
                className="mt-3 rounded-[10px] border border-white/15 px-3.5 py-2 text-[12px] text-white hover:bg-white/[0.06]"
              >
                Pilih Paket K3 (3 lembar)
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
