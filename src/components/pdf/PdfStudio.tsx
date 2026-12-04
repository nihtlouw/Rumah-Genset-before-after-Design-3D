import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  FileCheck2,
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
import { buildPdfFilename, getEnabledSheets, SHEET_CATALOG } from '../../lib/technical/sheetModel';
import { printTechnicalSheets } from '../../lib/printSheets';
import { TechnicalSheetSvg } from './TechnicalSheetSvg';
import { ModeSwitch, Segmented, ToggleRow } from '../ui';
import { cn } from '../../utils/cn';

const INPUT =
  'w-full rounded-lg border border-white/10 bg-black/35 px-2.5 py-2 text-[12px] text-[#edf2ea] outline-none transition placeholder:text-mist-2/60 focus:border-lime/60 focus:ring-1 focus:ring-lime/20';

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

function CardTitle({ step, title, right }: { step: string; title: string; right?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2 border-b border-white/[0.08] pb-2.5">
      <div className="flex items-center gap-2">
        <span className="flex h-5 w-5 items-center justify-center rounded-md bg-lime/15 font-mono-tech text-[10px] font-bold text-lime">
          {step}
        </span>
        <h3 className="text-[13px] font-semibold text-[#e8efe4]">{title}</h3>
      </div>
      {right}
    </div>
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
  const filename = buildPdfFilename(meta.documentNo, settings.variant, meta.revision);
  const metaIncomplete =
    !meta.company.trim() ||
    meta.company === 'Nama Perusahaan' ||
    !meta.preparedBy.trim() ||
    !meta.checkedBy.trim();

  const adjustedNotice =
    settings.paperSize === 'A4' && settings.scale === '1:50'
      ? 'Skala 1:50 terlalu besar untuk kertas A4. Lembar denah otomatis memakai skala 1:75 agar tidak ada gambar yang terpotong.'
      : null;

  const setPreset = (preset: 'k3' | 'all' | 'none') => {
    const next = { ...settings.sheets };
    SHEET_CATALOG.forEach((s) => {
      next[s.id] = preset === 'all' ? true : preset === 'none' ? false : !!s.recommended;
    });
    updatePdfSettings({ sheets: next });
  };

  const handleDownload = () => {
    if (!enabled.length || exporting) return;
    setExporting(true);
    setExportError(null);
    // Beri waktu 1 frame agar status "Membuat PDF..." sempat terlihat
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
    <div className="grid items-start gap-5 xl:grid-cols-[380px_minmax(0,1fr)]">
      {/* ================= KOLOM PENGATURAN ================= */}
      <div className="flex min-w-0 flex-col gap-4">
        {/* 1. Kop & pengesahan */}
        <section className="rounded-2xl border border-white/10 bg-[#0d1517] p-4">
          <CardTitle
            step="1"
            title="Kop & pengesahan perusahaan"
            right={
              metaIncomplete ? (
                <span className="rounded-full border border-amber/30 bg-amber/10 px-2 py-0.5 text-[10px] text-amber">
                  Lengkapi
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] text-lime">
                  <CheckCircle2 size={12} /> Lengkap
                </span>
              )
            }
          />
          <div className="space-y-2.5">
            <Field label="Nama perusahaan" value={meta.company} onChange={(v) => updateProjectMeta({ company: v })} placeholder="PT Nama Perusahaan" maxLength={60} />
            <Field label="Nama proyek / gedung" value={meta.projectName} onChange={(v) => updateProjectMeta({ projectName: v })} maxLength={70} />
            <div className="grid grid-cols-[1fr_76px] gap-2.5">
              <Field label="Nomor dokumen" value={meta.documentNo} onChange={(v) => updateProjectMeta({ documentNo: v })} placeholder="RG-GDGG-001" maxLength={30} />
              <Field label="Revisi" value={meta.revision} onChange={(v) => updateProjectMeta({ revision: v })} placeholder="00" maxLength={6} />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <Field label="Lokasi" value={meta.location} onChange={(v) => updateProjectMeta({ location: v })} maxLength={40} />
              <Field label="Tanggal dokumen" type="date" value={meta.date} onChange={(v) => updateProjectMeta({ date: v })} />
            </div>
            <div className="grid grid-cols-1 gap-2.5 border-t border-white/[0.07] pt-2.5 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
              <Field label="Disusun oleh" value={meta.preparedBy} onChange={(v) => updateProjectMeta({ preparedBy: v })} placeholder="Nama drafter" maxLength={28} />
              <Field label="Diperiksa oleh" value={meta.checkedBy} onChange={(v) => updateProjectMeta({ checkedBy: v })} placeholder="Nama checker" maxLength={28} />
              <Field label="Disetujui oleh" value={meta.approvedBy} onChange={(v) => updateProjectMeta({ approvedBy: v })} placeholder="Manajer / K3" maxLength={28} />
            </div>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-mist">Status penerbitan</span>
              <select
                value={errors > 0 && meta.status === 'Disetujui Lapangan' ? 'Review Internal' : meta.status}
                onChange={(e) => updateProjectMeta({ status: e.target.value as DocumentStatus })}
                className={INPUT}
              >
                <option value="Draf Konsep" className="bg-[#10181a]">Draf Konsep</option>
                <option value="Review Internal" className="bg-[#10181a]">Review Internal</option>
                <option value="Disetujui Lapangan" disabled={errors > 0} className="bg-[#10181a]">
                  Disetujui Lapangan {errors > 0 ? '(terkunci: masih ada error)' : ''}
                </option>
              </select>
            </label>
          </div>
        </section>

        {/* 2. Kertas & skala */}
        <section className="rounded-2xl border border-white/10 bg-[#0d1517] p-4">
          <CardTitle step="2" title="Skenario, kertas & skala" />
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-mist">Skenario yang dicetak</span>
              <ModeSwitch mode={settings.variant} onChange={(v) => updatePdfSettings({ variant: v })} compact />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-mist">Ukuran kertas</span>
              <Segmented<PaperSize>
                value={settings.paperSize}
                onChange={(v) => updatePdfSettings({ paperSize: v })}
                options={[
                  { value: 'A4', label: 'A4 Landscape' },
                  { value: 'A3', label: 'A3 Landscape' },
                ]}
                size="sm"
              />
            </div>
            <label className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-mist">Skala gambar</span>
              <select
                value={settings.scale}
                onChange={(e) => updatePdfSettings({ scale: e.target.value as ScaleOption })}
                className="w-[190px] rounded-lg border border-white/10 bg-black/35 px-2.5 py-1.5 text-[12px] text-white outline-none focus:border-lime/60"
              >
                <option value="fit" className="bg-[#10181a]">Otomatis (disarankan)</option>
                <option value="1:50" className="bg-[#10181a]">1 : 50 {settings.paperSize === 'A3' ? '(pas A3)' : ''}</option>
                <option value="1:75" className="bg-[#10181a]">1 : 75 {settings.paperSize === 'A4' ? '(pas A4)' : ''}</option>
                <option value="1:100" className="bg-[#10181a]">1 : 100</option>
              </select>
            </label>
            <p className="rounded-lg bg-white/[0.03] px-2.5 py-2 text-[11px] leading-snug text-mist-2">
              {settings.paperSize === 'A4'
                ? 'Otomatis A4: denah 1:75 · tampak & potongan 1:100 (skala ISO).'
                : 'Otomatis A3: denah 1:50 · tampak & potongan 1:75 (lebih lega untuk rapat).'}
            </p>
            {adjustedNotice && (
              <p className="flex items-start gap-2 rounded-lg border border-amber/25 bg-amber/[0.07] px-2.5 py-2 text-[11px] leading-snug text-amber">
                <Info size={13} className="mt-0.5 shrink-0" /> {adjustedNotice}
              </p>
            )}
            <div className="border-t border-white/[0.07] pt-1">
              <ToggleRow
                label="Garis dimensi"
                description="Ukuran & jarak bebas pada gambar"
                checked={settings.showDimensions}
                onChange={(v) => updatePdfSettings({ showDimensions: v })}
              />
              <ToggleRow
                label="Cetak hitam-putih"
                description="Kontras aman untuk fotokopi / printer B&W"
                checked={settings.monochrome}
                onChange={(v) => updatePdfSettings({ monochrome: v })}
              />
            </div>
          </div>
        </section>

        {/* 3. Pilih lembar */}
        <section className="rounded-2xl border border-white/10 bg-[#0d1517] p-4">
          <CardTitle
            step="3"
            title={`Lembar gambar (${enabled.length})`}
            right={
              <div className="flex gap-1">
                <button type="button" onClick={() => setPreset('k3')} className="rounded-md border border-white/10 px-2 py-0.5 text-[10px] text-lime hover:bg-lime/10">
                  Paket K3
                </button>
                <button type="button" onClick={() => setPreset('all')} className="rounded-md border border-white/10 px-2 py-0.5 text-[10px] text-mist hover:text-white">
                  Semua
                </button>
              </div>
            }
          />
          <div className="space-y-1.5">
            {SHEET_CATALOG.map((sheet) => {
              const checked = settings.sheets[sheet.id];
              return (
                <label
                  key={sheet.id}
                  className={cn(
                    'flex cursor-pointer items-start gap-2.5 rounded-xl border p-2.5 transition',
                    checked ? 'border-lime/25 bg-lime/[0.04]' : 'border-white/[0.07] bg-black/15 opacity-75 hover:opacity-100',
                  )}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => updatePdfSettings({ sheets: { ...settings.sheets, [sheet.id]: e.target.checked } })}
                    className="mt-1 h-4 w-4 shrink-0 accent-[#c6f75c]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="rounded bg-white/[0.07] px-1.5 py-0.5 font-mono-tech text-[10px] font-bold text-[#dfe7da]">
                        {sheet.code}
                      </span>
                      <span className="text-[12px] font-medium text-[#e5ece1]">{sheet.shortTitle}</span>
                      {sheet.recommended && <span className="ml-auto text-[9.5px] uppercase text-lime/80">utama</span>}
                    </span>
                    <span className="mt-1 block text-[11px] leading-snug text-mist-2">{sheet.description}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </section>

        {/* Aksi unduh */}
        <div className="rounded-2xl border border-lime/25 bg-[#101a13] p-4 xl:sticky xl:bottom-4">
          <div className="mb-2.5 flex items-start gap-2 text-[11px] leading-snug">
            {errors > 0 ? (
              <>
                <ShieldAlert size={14} className="mt-0.5 shrink-0 text-rust" />
                <span className="text-rust">
                  Ada <b>{errors} error</b> desain. PDF tetap dapat diunduh dengan stempel <b>PERLU PERBAIKAN</b>.
                </span>
              </>
            ) : warns > 0 ? (
              <>
                <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber" />
                <span className="text-amber">
                  {warns} perhatian tercatat otomatis pada lembar pemeriksaan & stempel gambar.
                </span>
              </>
            ) : (
              <>
                <FileCheck2 size={14} className="mt-0.5 shrink-0 text-lime" />
                <span className="text-lime">Semua parameter konsep terpenuhi. Tetap verifikasi lapangan sebelum pelaksanaan.</span>
              </>
            )}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!enabled.length || exporting}
              className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-lime px-4 py-2.5 text-[13px] font-semibold text-ink transition hover:bg-[#d6ff7f] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {exporting ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              {exporting ? 'Membuat PDF...' : `Unduh PDF (${enabled.length} lembar)`}
            </button>
            <button
              type="button"
              onClick={printTechnicalSheets}
              disabled={!enabled.length}
              title="Cetak lewat dialog browser"
              className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 px-3 text-[12px] text-mist transition hover:border-white/30 hover:text-white disabled:opacity-40"
            >
              <Printer size={15} /> Cetak
            </button>
          </div>
          <p className="mt-2 truncate font-mono-tech text-[10px] text-mist-2" title={filename}>
            {enabled.length ? filename : 'Pilih minimal 1 lembar gambar'}
          </p>
          {exportedName && (
            <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-lime" role="status">
              <CheckCircle2 size={12} /> PDF berhasil diunduh
            </p>
          )}
          {exportError && <p className="mt-1.5 text-[11px] text-rust">{exportError}</p>}
        </div>
      </div>

      {/* ================= PRATINJAU LEMBAR ================= */}
      <div className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0b1214]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <FileText size={15} className="shrink-0 text-lime" />
            <div className="min-w-0">
              <p className="truncate text-[13px] font-medium text-[#e8efe4]">
                {activeSheet ? `${activeSheet.code} · ${activeSheet.shortTitle}` : 'Belum ada lembar dipilih'}
              </p>
              <p className="font-mono-tech text-[10px] uppercase tracking-[0.06em] text-mist-2">
                Pratinjau 1:1 dengan PDF · {settings.paperSize} landscape
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-white/10 bg-black/30 p-0.5">
              <button
                type="button"
                aria-label="Lembar sebelumnya"
                disabled={previewIndex <= 0}
                onClick={() => setPreviewIndex((i) => Math.max(0, i - 1))}
                className="rounded-md p-1.5 text-mist hover:text-white disabled:opacity-30"
              >
                <ChevronLeft size={15} />
              </button>
              <span className="min-w-[52px] text-center font-mono-tech text-[11px] text-mist">
                {enabled.length ? `${previewIndex + 1} / ${enabled.length}` : '0 / 0'}
              </span>
              <button
                type="button"
                aria-label="Lembar berikutnya"
                disabled={previewIndex >= enabled.length - 1}
                onClick={() => setPreviewIndex((i) => Math.min(enabled.length - 1, i + 1))}
                className="rounded-md p-1.5 text-mist hover:text-white disabled:opacity-30"
              >
                <ChevronRight size={15} />
              </button>
            </div>
            <div className="hidden items-center rounded-lg border border-white/10 bg-black/30 p-0.5 sm:inline-flex">
              <button
                type="button"
                aria-label="Perkecil pratinjau"
                onClick={() => setZoom((z) => Math.max(0.7, Number((z - 0.2).toFixed(1))))}
                className="rounded-md p-1.5 text-mist hover:text-white"
              >
                <Minus size={14} />
              </button>
              <span className="w-11 text-center font-mono-tech text-[10px] text-mist">{Math.round(zoom * 100)}%</span>
              <button
                type="button"
                aria-label="Perbesar pratinjau"
                onClick={() => setZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(1))))}
                className="rounded-md p-1.5 text-mist hover:text-white"
              >
                <Plus size={14} />
              </button>
              <button
                type="button"
                title="Muat lebar layar"
                onClick={() => setZoom(1)}
                className={cn('rounded-md p-1.5', zoom === 1 ? 'text-lime' : 'text-mist hover:text-white')}
              >
                <Maximize size={13} />
              </button>
            </div>
          </div>
        </div>

        {enabled.length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto border-b border-white/[0.06] px-4 py-2 no-scrollbar">
            {enabled.map((sheet, i) => (
              <button
                key={sheet.id}
                type="button"
                onClick={() => setPreviewIndex(i)}
                className={cn(
                  'shrink-0 rounded-lg border px-2.5 py-1 font-mono-tech text-[10.5px] transition',
                  i === previewIndex
                    ? 'border-lime/40 bg-lime/15 text-lime'
                    : 'border-white/10 text-mist-2 hover:text-white',
                )}
              >
                {sheet.code} · {sheet.shortTitle}
              </button>
            ))}
          </div>
        )}

        <div className="max-h-[820px] overflow-auto bg-[#080d0f] p-3 sm:p-5">
          {activeSheet ? (
            <div
              className="mx-auto bg-white shadow-[0_25px_70px_-20px_rgba(0,0,0,0.95)] ring-1 ring-white/10 transition-[width] duration-200"
              style={{ width: `${Math.round(zoom * 100)}%`, minWidth: zoom > 1 ? `${Math.round(zoom * 100)}%` : '280px' }}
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
              <FileText size={28} className="text-mist-2" />
              <p className="mt-3 text-[14px] font-medium text-[#dfe7da]">Belum ada lembar yang dipilih</p>
              <p className="mt-1 max-w-sm text-[12px] text-mist-2">
                Centang minimal satu lembar di panel kiri, atau gunakan preset <b>Paket K3</b> untuk Tata Letak Genset, Tata Letak APAR, dan Pemeriksaan Desain.
              </p>
              <button
                type="button"
                onClick={() => setPreset('k3')}
                className="mt-4 rounded-xl border border-lime/30 bg-lime/10 px-3.5 py-2 text-[12px] font-medium text-lime hover:bg-lime/20"
              >
                Pilih Paket K3 (3 lembar)
              </button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] px-4 py-2.5 text-[11px] text-mist-2">
          <span>PDF vektor asli · garis tajam di segala zoom · teks bisa dicari & disalin</span>
          <span>Kop tersimpan otomatis di browser ini</span>
        </div>
      </div>
    </div>
  );
}
