import { useCallback, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Database,
  FileDown,
  Flame,
  GitCompareArrows,
  Info,
  Layers,
  MousePointerClick,
  PencilRuler,
  Ruler,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import Header from './components/Header';
import { FloorPlan } from './components/plan/FloorPlan';
import { PrintPlan } from './components/plan/PrintPlan';
import { BackElevation, CrossSection, FrontElevation, LeftElevation, RightElevation } from './components/plan/Elevations';
import { Viewer3D, type PovRequest } from './components/three/Viewer3D';
import { Editor } from './components/Editor';
import { ConceptNotes, QuantityTable } from './components/ConceptNotes';
import { Legend } from './components/Guide';
import { DesignChecks } from './components/DesignChecks';
import { SaveStatus, VersionsPanel } from './components/SavePanel';
import { PdfStudio } from './components/pdf/PdfStudio';
import { DataPill, GhostButton, ModeSwitch, SolidButton, StatBlock } from './components/ui';
import { useDesigns, type DesignsApi } from './hooks/useDesigns';
import { derive, m2 } from './lib/geometry';
import { aparDoorDistance, checkDesign, summarizeChecks } from './lib/checks';
import { REQUEST_PRINT_EVENT } from './lib/printSheets';
import { MATERIAL_LABEL } from './data/defaults';
import type { PlanLayer, POV, SheetId, Variant, ViewOptions, WorkspaceId } from './types';
import { cn } from './utils/cn';

const DEFAULT_OPTS: ViewOptions = {
  showDimensions: true,
  showLabels: true,
  showRoof: true,
  transparentWalls: false,
  showContext: true,
  autoRotate: false,
};

const HASH_TO_WORKSPACE: Record<string, { workspace: WorkspaceId; dataTab?: DataTab }> = {
  '#denah': { workspace: 'plan' },
  '#ringkasan': { workspace: 'plan' },
  '#model': { workspace: 'model' },
  '#dokumen': { workspace: 'pdf' },
  '#pdf': { workspace: 'pdf' },
  '#data': { workspace: 'data', dataTab: 'quantity' },
  '#banding': { workspace: 'data', dataTab: 'compare' },
  '#riwayat': { workspace: 'data', dataTab: 'versions' },
};

const WORKSPACE_HASH: Record<WorkspaceId, string> = {
  plan: '#denah',
  model: '#model',
  pdf: '#dokumen',
  data: '#data',
};

type DataTab = 'compare' | 'quantity' | 'versions';
type SideTab = 'edit' | 'checks';

const PLAN_TABS: { id: PlanLayer; label: string; icon: React.ReactNode; section: string | null }[] = [
  { id: 'all', label: 'Denah Umum', icon: <Ruler size={13} />, section: '01' },
  { id: 'genset', label: 'Tata Letak Genset', icon: <SlidersHorizontal size={13} />, section: '03' },
  { id: 'apar', label: 'Tata Letak APAR', icon: <Flame size={13} />, section: '04' },
  { id: 'elevations', label: 'Tampak & Potongan', icon: <Layers size={13} />, section: null },
];

const LAYER_TO_SHEET: Record<PlanLayer, SheetId> = {
  all: 'floorplan',
  genset: 'genset',
  apar: 'apar',
  elevations: 'elevationsFb',
};

function ActionToast({ action }: { action: DesignsApi['lastAction'] }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!action) return;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 3400);
    return () => window.clearTimeout(timer);
  }, [action]);

  if (!action || !visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'no-print rise-in fixed bottom-4 right-4 z-[70] flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-xl border px-4 py-3 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.95)] backdrop-blur-xl sm:bottom-6 sm:right-6',
        action.tone === 'warn'
          ? 'border-amber/35 bg-[#241a10]/95 text-amber'
          : 'border-lime/30 bg-[#101a13]/95 text-lime',
      )}
    >
      <span className={cn('h-2 w-2 shrink-0 rounded-full', action.tone === 'warn' ? 'bg-amber' : 'bg-lime')} />
      <span className="text-[12px] font-medium">{action.text}</span>
    </div>
  );
}

export default function App() {
  const api = useDesigns();
  const { designs } = api;

  const initialRoute = useMemo(() => {
    if (typeof window === 'undefined') return { workspace: 'plan' as WorkspaceId };
    return HASH_TO_WORKSPACE[window.location.hash] ?? { workspace: 'plan' as WorkspaceId };
  }, []);

  const [workspace, setWorkspace] = useState<WorkspaceId>(initialRoute.workspace);
  const [dataTab, setDataTab] = useState<DataTab>(initialRoute.dataTab ?? 'compare');
  const [mode, setMode] = useState<Variant>('after');
  const [planLayer, setPlanLayer] = useState<PlanLayer>('all');
  const [sideTab, setSideTab] = useState<SideTab>('edit');
  const [compare, setCompare] = useState(false);
  const [showDetailDims, setShowDetailDims] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pov, setPov] = useState<PovRequest>({ pov: 'iso', n: 0 });
  const [opts, setOpts] = useState<ViewOptions>(DEFAULT_OPTS);
  const [pdfFocusSheet, setPdfFocusSheet] = useState<SheetId | null>(null);
  const [printMounted, setPrintMounted] = useState(false);
  const [showHint, setShowHint] = useState(() => {
    try {
      return localStorage.getItem('rumah-genset.hint.dismissed.v2') !== '1';
    } catch {
      return true;
    }
  });

  const design = designs[mode];
  const g = derive(design);
  const beforeG = derive(designs.before);
  const afterG = derive(designs.after);
  const checks = useMemo(() => checkDesign(design), [design]);
  const checkSummary = useMemo(() => summarizeChecks(checks), [checks]);
  const apars = design.apars ?? [];

  const goWorkspace = useCallback((next: WorkspaceId, nextDataTab?: DataTab) => {
    setWorkspace(next);
    if (nextDataTab) setDataTab(nextDataTab);
    if (next === 'pdf') {
      api.updatePdfSettings({ variant: mode });
    }
    const hash = next === 'data' && nextDataTab === 'versions' ? '#riwayat' : next === 'data' && nextDataTab === 'compare' ? '#banding' : WORKSPACE_HASH[next];
    try {
      window.history.replaceState(null, '', hash);
    } catch {
      /* ignore */
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [api, mode]);

  useEffect(() => {
    const onHash = () => {
      const route = HASH_TO_WORKSPACE[window.location.hash];
      if (route) {
        setWorkspace(route.workspace);
        if (route.dataTab) setDataTab(route.dataTab);
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Lembar cetak hanya dipasang sesaat sebelum dialog cetak dibuka (termasuk Ctrl/Cmd+P).
  useEffect(() => {
    const onBefore = () => flushSync(() => setPrintMounted(true));
    const onAfter = () => setPrintMounted(false);
    const mql = window.matchMedia('print');
    const onMedia = (e: MediaQueryListEvent) => {
      if (!e.matches) setPrintMounted(false);
    };
    window.addEventListener('beforeprint', onBefore);
    window.addEventListener('afterprint', onAfter);
    window.addEventListener(REQUEST_PRINT_EVENT, onBefore);
    mql.addEventListener?.('change', onMedia);
    return () => {
      window.removeEventListener('beforeprint', onBefore);
      window.removeEventListener('afterprint', onAfter);
      window.removeEventListener(REQUEST_PRINT_EVENT, onBefore);
      mql.removeEventListener?.('change', onMedia);
    };
  }, []);

  const selection = useMemo(() => {
    if (!selectedId) return null;
    const column = design.columns.find((item) => item.id === selectedId);
    if (column) {
      return {
        kicker: column.isNew ? 'Tiang baru' : 'Tiang existing',
        label: column.label,
        meta: `As (${column.x}, ${column.z}) cm · ${column.size} × ${column.size} cm`,
        dims: [
          { label: 'Posisi X', value: `${column.x} cm` },
          { label: 'Posisi Z', value: `${column.z} cm` },
          { label: 'Penampang', value: `${column.size} × ${column.size} cm` },
          { label: 'Tinggi', value: `${column.x < g.ext ? Math.round(g.canopy?.wallH ?? g.wallH) : g.wallH} cm` },
        ],
      };
    }
    const genset = design.gensets.find((item) => item.id === selectedId);
    if (genset) {
      return {
        kicker: genset.isNew ? 'Genset baru' : 'Genset existing',
        label: genset.label,
        meta: `${genset.w} × ${genset.d} × ${genset.h} cm · ${genset.foundationH > 0 ? `pondasi ${genset.foundationH} cm` : 'tanpa pondasi'}`,
        dims: [
          { label: 'Jarak kiri', value: `${genset.x} cm` },
          { label: 'Jarak kanan', value: `${g.totalWidth - genset.x - genset.w} cm` },
          { label: 'Jarak belakang', value: `${genset.z} cm` },
          { label: 'Jarak depan', value: `${g.depth - genset.z - genset.d} cm` },
        ],
      };
    }
    const apar = apars.find((item) => item.id === selectedId);
    if (apar) {
      return {
        kicker: 'APAR · Proteksi kebakaran',
        label: `${apar.label} — ${apar.media} ${apar.capacityKg} kg`,
        meta: `Titik (${apar.x}, ${apar.z}) cm · pegangan ${apar.mountHeight} cm dari lantai`,
        dims: [
          { label: 'Media', value: apar.media },
          { label: 'Kapasitas', value: `${apar.capacityKg} kg` },
          { label: 'Tinggi pasang', value: `${apar.mountHeight} cm` },
          { label: 'Jarak ke pintu', value: `${aparDoorDistance(design, apar, g)} cm` },
        ],
      };
    }

    const pseudo: Record<string, { kicker: string; label: string; meta: string; dims: { label: string; value: string }[] }> = {
      roof: {
        kicker: 'Atap pelana',
        label: 'Atap utama',
        meta: `Rangka baja · kemiringan ${g.pitchDeg.toFixed(1)}° · tritisan ${design.overhang} cm`,
        dims: [
          { label: 'Puncak atap', value: `${g.ridgeH} cm` },
          { label: 'Tepi atap (eave)', value: `${Math.round(g.eaveH)} cm` },
          { label: 'Bentang + tritisan', value: `${design.width + design.overhang * 2} cm` },
          { label: 'Luas atap total', value: m2(g.roofArea) },
        ],
      },
      canopy: {
        kicker: 'Atap datar',
        label: 'Atap perluasan',
        meta: g.canopy ? `Datar, tinggi ${Math.round(g.canopy.y)} cm · lebar ${Math.round(g.canopy.len)} cm` : 'Tidak aktif',
        dims: [
          { label: 'Tinggi', value: `${Math.round(g.canopy?.y ?? 0)} cm` },
          { label: 'Lebar', value: `${Math.round(g.canopy?.len ?? 0)} cm` },
          { label: 'Luas', value: m2(g.canopy?.area ?? 0) },
          { label: 'Selisih ke eave', value: `${Math.round(g.eaveH - (g.canopy?.y ?? 0))} cm` },
        ],
      },
      walls: {
        kicker: 'Selubung',
        label: 'Dinding & ventilasi',
        meta: `${MATERIAL_LABEL[design.wallMaterial]} · ${design.extension.enabled ? `perluasan ${MATERIAL_LABEL[design.extension.material]}` : 'tanpa perluasan'}`,
        dims: [
          { label: 'Tinggi dinding', value: `${design.wallHeight} cm` },
          { label: 'Luas dinding', value: m2(g.wallArea) },
          { label: 'Bidang dinding', value: `${g.walls.length} segmen` },
          { label: 'Tinggi perluasan', value: `${Math.round(g.canopy?.wallH ?? g.wallH)} cm` },
        ],
      },
      door: {
        kicker: 'Akses keluar / servis',
        label: 'Pintu utama',
        meta: `Dinding ${design.door.wall} · bukaan ke luar · offset ${design.door.offset} cm`,
        dims: [
          { label: 'Lebar', value: `${design.door.width} cm` },
          { label: 'Tinggi', value: `${design.door.height} cm` },
          { label: 'Posisi', value: `${design.door.offset} cm` },
          { label: 'Ambang', value: 'Rata lantai' },
        ],
      },
      fence: {
        kicker: 'Batas lahan',
        label: 'Pagar BRC',
        meta: design.fence.visible ? `Sisi kiri · jarak ${design.fence.gap} cm` : 'Disembunyikan',
        dims: [
          { label: 'Tinggi', value: `${design.fence.height} cm` },
          { label: 'Jarak ke dinding', value: `${design.fence.gap} cm` },
          { label: 'Panjang', value: `${design.depth} cm` },
          { label: 'Status', value: design.fence.visible ? 'Tampil' : 'Nonaktif' },
        ],
      },
      site: {
        kicker: 'Tapak',
        label: 'Lahan & slab',
        meta: `Footprint ${g.totalWidth} × ${g.depth} cm`,
        dims: [
          { label: 'Luas lantai', value: m2(g.floorArea) },
          { label: 'Luas perluasan', value: m2(g.addedArea) },
          { label: 'Volume pondasi', value: `${g.foundationVolume.toFixed(2)} m³` },
          { label: 'Jumlah tiang', value: `${design.columns.length} bh` },
        ],
      },
    };
    return pseudo[selectedId] ?? null;
  }, [selectedId, design, g, apars]);

  const goPov = (next: POV) => setPov((request) => ({ pov: next, n: request.n + 1 }));
  const toggleOpt = (key: keyof ViewOptions) => setOpts((options) => ({ ...options, [key]: !options[key] }));

  const openPdfForLayer = (layer: PlanLayer) => {
    const sheet = LAYER_TO_SHEET[layer];
    setPdfFocusSheet(sheet);
    goWorkspace('pdf');
  };

  const activePlanTab = PLAN_TABS.find((t) => t.id === planLayer) ?? PLAN_TABS[0];

  // Pintasan keyboard yang ringkas: 1–4 ruang kerja, B/A skenario, V banding, Ctrl/Cmd+S simpan.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        api.saveVersion(undefined, api.activeVersionId);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === '1') goWorkspace('plan');
      else if (key === '2') goWorkspace('model');
      else if (key === '3') goWorkspace('pdf');
      else if (key === '4') goWorkspace('data');
      else if (key === 'b') setMode('before');
      else if (key === 'a') setMode('after');
      else if (key === 'v') setCompare((value) => !value);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [api, goWorkspace]);

  const workspaceDescriptions: Record<WorkspaceId, string> = {
    plan: 'Tarik genset, tiang, atau APAR langsung pada denah — atau ketik ukuran presisi di panel sebelah kanan.',
    model: 'Periksa bentuk atap pelana, atap datar perluasan, ketinggian pintu, dan posisi peralatan dari segala sisi.',
    pdf: 'Lengkapi kop perusahaan, pilih lembar gambar, periksa pratinjau, lalu unduh PDF vektor untuk koordinasi & K3.',
    data: 'Bandingkan kondisi existing dengan rencana, cek rekap kuantitas, dan simpan versi desain.',
  };

  const abcCount = apars.filter((a) => a.media === 'ABC Powder').length;
  const co2Count = apars.filter((a) => a.media === 'CO2').length;

  return (
    <>
      <div className="app-shell relative min-h-screen overflow-x-hidden bg-ink text-[#edf2ea]">
        <div className="relative z-[1]">
          <Header
            workspace={workspace}
            onWorkspace={(w) => goWorkspace(w)}
            mode={mode}
            onMode={setMode}
            api={api}
            issueCount={{ errors: checkSummary.errors, warns: checkSummary.warns }}
          />

          <main className="mx-auto max-w-[1480px] px-4 pb-14 sm:px-6 lg:px-8">
            {/* ================= RINGKASAN PROYEK RINGKAS ================= */}
            <section className="relative border-b border-white/[0.08] pb-5 pt-6">
              <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-64 tech-grid opacity-30 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
              <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
                <div className="min-w-0">
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px] text-mist-2">
                    <span className="font-medium text-mist">{api.projectMeta.company}</span>
                    <span>·</span>
                    <span className="font-mono-tech">{api.projectMeta.documentNo} · Rev {api.projectMeta.revision}</span>
                    <span>·</span>
                    <SaveStatus api={api} />
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <h1 className="font-display text-[26px] font-semibold leading-tight tracking-[-0.03em] text-[#f3f7ef] sm:text-[30px]">
                      {api.projectMeta.projectName}
                    </h1>
                    <div className="xl:hidden">
                      <ModeSwitch mode={mode} onChange={setMode} compact />
                    </div>
                  </div>
                  <p className="mt-1.5 max-w-2xl text-[13px] leading-relaxed text-mist">{workspaceDescriptions[workspace]}</p>
                </div>

                {/* Stepper alur kerja */}
                <ol className="flex shrink-0 items-center gap-1 rounded-xl border border-white/[0.08] bg-black/25 p-1.5">
                  {[
                    { id: 'plan' as const, n: '1', label: 'Atur Tata Letak' },
                    { id: 'model' as const, n: '2', label: 'Cek 3D & K3' },
                    { id: 'pdf' as const, n: '3', label: 'Unduh PDF' },
                  ].map((step, i) => {
                    const active =
                      (step.id === 'plan' && workspace === 'plan') ||
                      (step.id === 'model' && workspace === 'model') ||
                      (step.id === 'pdf' && workspace === 'pdf');
                    return (
                      <li key={step.id} className="flex items-center">
                        {i > 0 && <ChevronRight size={13} className="mx-0.5 text-mist-2/50" />}
                        <button
                          type="button"
                          onClick={() => goWorkspace(step.id, step.id === 'model' ? undefined : undefined)}
                          className={cn(
                            'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[11.5px] font-medium transition',
                            active ? 'bg-lime text-ink' : 'text-mist hover:bg-white/[0.05] hover:text-white',
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-5 w-5 items-center justify-center rounded-full font-mono-tech text-[10px] font-bold',
                              active ? 'bg-ink/15 text-ink' : 'border border-white/15 text-mist-2',
                            )}
                          >
                            {step.n}
                          </span>
                          {step.label}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>

              {/* Metrik utama */}
              <div className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
                <MetricCard
                  label={`Footprint · ${mode}`}
                  value={`${g.totalWidth} × ${g.depth}`}
                  unit="cm"
                  note={mode === 'after' ? `existing ${beforeG.totalWidth} cm (+${afterG.totalWidth - beforeG.totalWidth} cm)` : `rencana ${afterG.totalWidth} cm`}
                />
                <MetricCard label="Luas lantai" value={m2(g.floorArea)} note={`Luas atap ±${m2(g.roofArea)}`} />
                <MetricCard
                  label="Unit genset"
                  value={`${design.gensets.length} unit`}
                  note={`Target ruang servis ${design.serviceClearance ?? 100} cm`}
                  onClick={() => {
                    setPlanLayer('genset');
                    goWorkspace('plan');
                  }}
                />
                <MetricCard
                  label="Titik APAR"
                  value={`${apars.length} titik`}
                  note={`${abcCount} ABC Powder · ${co2Count} CO2`}
                  onClick={() => {
                    setPlanLayer('apar');
                    goWorkspace('plan');
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    setSideTab('checks');
                    if (workspace !== 'plan') goWorkspace('plan');
                  }}
                  className={cn(
                    'col-span-2 rounded-xl border p-3 text-left transition sm:col-span-1',
                    checkSummary.errors > 0
                      ? 'border-rust/35 bg-rust/[0.07] hover:border-rust/60'
                      : checkSummary.warns > 0
                        ? 'border-amber/30 bg-amber/[0.05] hover:border-amber/50'
                        : 'border-lime/30 bg-lime/[0.05] hover:border-lime/50',
                  )}
                >
                  <span className="flex items-center justify-between text-[10.5px] font-medium uppercase tracking-[0.06em] text-mist-2">
                    Pemeriksaan desain
                    {checkSummary.errors > 0 || checkSummary.warns > 0 ? (
                      <AlertTriangle size={13} className={checkSummary.errors > 0 ? 'text-rust' : 'text-amber'} />
                    ) : (
                      <CheckCircle2 size={13} className="text-lime" />
                    )}
                  </span>
                  <p
                    className={cn(
                      'mt-1.5 font-display text-[18px] font-semibold leading-none',
                      checkSummary.errors > 0 ? 'text-rust' : checkSummary.warns > 0 ? 'text-amber' : 'text-lime',
                    )}
                  >
                    {checkSummary.errors} error · {checkSummary.warns} perhatian
                  </p>
                  <span className="mt-1.5 block text-[11px] text-mist-2">Klik untuk melihat rincian →</span>
                </button>
              </div>

              {showHint && workspace === 'plan' && (
                <div className="no-print mt-3 flex items-start justify-between gap-3 rounded-xl border border-steel/20 bg-steel/[0.05] px-3.5 py-2.5">
                  <p className="flex items-start gap-2 text-[12px] leading-snug text-[#c9d8dc]">
                    <Info size={14} className="mt-0.5 shrink-0 text-steel" />
                    <span>
                      <b>Alur cepat:</b> pilih tab <b>Tata Letak Genset</b> atau <b>Tata Letak APAR</b> → geser objek di denah →
                      cek panel <b>Pemeriksaan</b> → klik <b>Jadikan PDF</b> untuk mengisi kop perusahaan & mengunduh dokumen.
                    </span>
                  </p>
                  <button
                    type="button"
                    aria-label="Tutup petunjuk"
                    onClick={() => {
                      setShowHint(false);
                      try {
                        localStorage.setItem('rumah-genset.hint.dismissed.v2', '1');
                      } catch {
                        /* ignore */
                      }
                    }}
                    className="rounded-md p-1 text-mist-2 hover:bg-white/10 hover:text-white"
                  >
                    <X size={14} />
                  </button>
                </div>
              )}
            </section>

            {/* ================= WORKSPACE 1: TATA LETAK ================= */}
            {workspace === 'plan' && (
              <section id="denah" className="section-anchor pt-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div role="tablist" aria-label="Jenis gambar 2D" className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-black/25 p-1">
                    {PLAN_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={planLayer === tab.id}
                        onClick={() => {
                          setPlanLayer(tab.id);
                          setSelectedId(null);
                          if (tab.section) setSideTab('edit');
                        }}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium transition',
                          planLayer === tab.id ? 'bg-white/[0.1] text-[#f1f6ec] shadow-sm' : 'text-mist hover:text-white',
                        )}
                      >
                        <span className={cn(planLayer === tab.id && (tab.id === 'apar' ? 'text-rust' : 'text-lime'))}>
                          {tab.icon}
                        </span>
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {planLayer !== 'elevations' && (
                      <>
                        <GhostButton onClick={() => setCompare((v) => !v)} active={compare} icon={<GitCompareArrows size={13} />}>
                          Bandingkan
                        </GhostButton>
                        <GhostButton
                          onClick={() => setShowDetailDims((v) => !v)}
                          active={showDetailDims}
                          icon={<Ruler size={13} />}
                        >
                          Dimensi
                        </GhostButton>
                      </>
                    )}
                    <SolidButton onClick={() => openPdfForLayer(planLayer)} icon={<FileDown size={14} />}>
                      Jadikan PDF
                    </SolidButton>
                  </div>
                </div>

                {planLayer !== 'elevations' ? (
                  <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_364px]">
                    {/* Kanvas denah */}
                    <div className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0d1517] shadow-[0_30px_80px_-55px_rgba(0,0,0,1)]">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-mist">
                            {activePlanTab.icon}
                          </span>
                          <div>
                            <p className="text-[13px] font-medium text-[#e4ebe0]">
                              {activePlanTab.label} — {mode === 'before' ? 'Existing (Before)' : 'Rencana (After)'}
                            </p>
                            <p className="text-[11px] text-mist-2">
                              {planLayer === 'apar'
                                ? 'Tarik simbol APAR merah untuk mengatur titik pemasangan.'
                                : planLayer === 'genset'
                                  ? 'Garis biru putus-putus menunjukkan target zona servis genset.'
                                  : 'Klik atau tarik genset, tiang, APAR, dan pintu pada denah.'}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <DataPill tone="steel">{g.totalWidth} × {g.depth} cm</DataPill>
                          <DataPill tone={design.extension.enabled ? 'lime' : 'neutral'}>
                            {design.extension.enabled ? `+ perluasan ${g.ext} cm` : 'tanpa perluasan'}
                          </DataPill>
                        </div>
                      </div>

                      <div className={cn('grid bg-paper', compare && 'lg:grid-cols-2')}>
                        {(compare ? (['before', 'after'] as Variant[]) : [mode]).map((variant) => (
                          <div
                            key={variant}
                            className={cn('min-w-0', compare && 'border-b border-white/10 lg:border-b-0 lg:border-r lg:last:border-r-0')}
                          >
                            {compare && (
                              <div className="flex items-center justify-between gap-2 border-b border-black/10 bg-[#e3e4d8] px-3 py-2 text-paperink">
                                <span className="text-[11.5px] font-semibold uppercase tracking-[0.04em]">
                                  {variant === 'before' ? 'Before · Existing' : 'After · Rencana'}
                                </span>
                                {mode !== variant && (
                                  <button type="button" onClick={() => setMode(variant)} className="text-[11px] font-medium underline">
                                    Edit skenario ini
                                  </button>
                                )}
                              </div>
                            )}
                            <FloorPlan
                              design={designs[variant]}
                              layer={planLayer}
                              onChange={(next) => {
                                if (mode !== variant) setMode(variant);
                                api.update(variant, () => next);
                              }}
                              selectedId={selectedId}
                              onSelect={(id) => {
                                setSelectedId(id);
                                if (id) {
                                  if (compare) setMode(variant);
                                  setSideTab('edit');
                                }
                              }}
                              showDetailDims={showDetailDims && !compare}
                              compact={compare}
                            />
                          </div>
                        ))}
                      </div>

                      {/* Strip detail elemen terpilih (hemat ruang, kontekstual) */}
                      <div className="border-t border-white/[0.08] bg-[#0b1315] px-4 py-3">
                        {selection ? (
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0">
                              <p className="font-mono-tech text-[9.5px] uppercase tracking-[0.08em] text-lime">{selection.kicker}</p>
                              <p className="truncate text-[13px] font-medium text-[#edf4e8]">{selection.label}</p>
                              <p className="text-[11px] text-mist-2">{selection.meta}</p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {selection.dims.map((dim) => (
                                <div key={dim.label} className="rounded-lg border border-white/[0.08] bg-black/25 px-2.5 py-1.5">
                                  <span className="block text-[9.5px] text-mist-2">{dim.label}</span>
                                  <span className="font-mono-tech text-[11px] text-[#e2eadc]">{dim.value}</span>
                                </div>
                              ))}
                              <button
                                type="button"
                                aria-label="Tutup detail elemen"
                                onClick={() => setSelectedId(null)}
                                className="rounded-lg p-1.5 text-mist-2 hover:bg-white/10 hover:text-white"
                              >
                                <X size={14} />
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px] text-mist-2">
                            <span className="inline-flex items-center gap-2">
                              <MousePointerClick size={14} className="text-lime" />
                              Klik elemen pada denah untuk melihat ukuran & membuka editor yang sesuai.
                            </span>
                            <span className="inline-flex items-center gap-3">
                              {planLayer !== 'apar' && (
                                <span className="inline-flex items-center gap-1.5">
                                  <span className="h-2.5 w-2.5 rounded-full bg-[#c62828]" /> APAR
                                </span>
                              )}
                              <span className="inline-flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 bg-[#26312b]" /> Dinding existing
                              </span>
                              <span className="inline-flex items-center gap-1.5">
                                <span className="h-2.5 w-2.5 bg-[#a8612b]" /> Baru / perluasan
                              </span>
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Panel kanan: Edit / Cek Desain */}
                    <div className="min-w-0 xl:sticky xl:top-20">
                      <div className="mb-2 grid grid-cols-2 gap-1 rounded-xl border border-white/[0.08] bg-black/30 p-1">
                        <button
                          type="button"
                          onClick={() => setSideTab('edit')}
                          className={cn(
                            'inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] font-medium transition',
                            sideTab === 'edit' ? 'bg-white/[0.1] text-white' : 'text-mist hover:text-white',
                          )}
                        >
                          <PencilRuler size={13} /> Edit ukuran
                        </button>
                        <button
                          type="button"
                          onClick={() => setSideTab('checks')}
                          className={cn(
                            'inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-[12px] font-medium transition',
                            sideTab === 'checks' ? 'bg-white/[0.1] text-white' : 'text-mist hover:text-white',
                          )}
                        >
                          <ShieldCheck size={13} /> Cek desain
                          {checkSummary.issues.length > 0 && (
                            <span
                              className={cn(
                                'rounded-full px-1.5 py-0.5 font-mono-tech text-[9.5px]',
                                checkSummary.errors > 0 ? 'bg-rust/20 text-rust' : 'bg-amber/20 text-amber',
                              )}
                            >
                              {checkSummary.issues.length}
                            </span>
                          )}
                        </button>
                      </div>

                      {sideTab === 'edit' ? (
                        <Editor
                          variant={mode}
                          design={design}
                          api={api}
                          selectedId={selectedId}
                          onSelect={setSelectedId}
                          requestedSection={activePlanTab.section}
                        />
                      ) : (
                        <div className="max-h-[78vh] overflow-hidden xl:max-h-[calc(100vh-8.5rem)]">
                          <DesignChecks
                            design={design}
                            variant={mode}
                            onSelect={(id) => {
                              setSelectedId(id);
                              setSideTab('edit');
                            }}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div>
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0d1517] px-4 py-3">
                      <p className="text-[12px] text-mist">
                        Tampak & potongan mengikuti angka editor skenario <b className="text-white">{mode.toUpperCase()}</b>. Gunakan{' '}
                        <b className="text-lime">Jadikan PDF</b> untuk lembar tampak & potongan A-A berskala.
                      </p>
                      <ModeSwitch mode={mode} onChange={setMode} compact />
                    </div>
                    <div className="grid gap-4 xl:grid-cols-2">
                      <FrontElevation design={design} />
                      <BackElevation design={design} />
                      <LeftElevation design={design} />
                      <RightElevation design={design} />
                    </div>
                    <div className="mt-4">
                      <CrossSection design={design} />
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* ================= WORKSPACE 2: MODEL 3D ================= */}
            {workspace === 'model' && (
              <section id="model" className="section-anchor pt-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <DataPill tone="lime">
                      <Box size={11} /> sinkron dengan denah 2D
                    </DataPill>
                    <span className="text-[12px] text-mist-2">Klik elemen pada model untuk membuka ukurannya di editor.</span>
                  </div>
                  <SolidButton onClick={() => openPdfForLayer('genset')} icon={<FileDown size={14} />}>
                    Buat Dokumen PDF
                  </SolidButton>
                </div>

                <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_364px]">
                  <div className="flex min-w-0 flex-col gap-3">
                    <Viewer3D
                      design={design}
                      options={opts}
                      request={pov}
                      mode={mode}
                      onPov={goPov}
                      onToggle={toggleOpt}
                      onReset={() => {
                        setOpts(DEFAULT_OPTS);
                        goPov('iso');
                      }}
                      selectedId={selectedId}
                      onSelect={setSelectedId}
                      selection={
                        selection
                          ? { title: selection.label, meta: selection.meta, dims: selection.dims }
                          : null
                      }
                      editorSlot={
                        <Editor
                          surface="dock"
                          variant={mode}
                          design={design}
                          api={api}
                          selectedId={selectedId}
                          onSelect={setSelectedId}
                        />
                      }
                    />
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0b1214] px-4 py-3">
                      <Legend />
                      <button
                        type="button"
                        onClick={() => {
                          setSideTab('checks');
                          goWorkspace('plan');
                        }}
                        className="inline-flex items-center gap-1.5 text-[11.5px] text-lime hover:underline"
                      >
                        <ClipboardCheck size={13} /> Lihat pemeriksaan desain ({checkSummary.issues.length})
                      </button>
                    </div>
                  </div>

                  <div className="min-w-0 xl:sticky xl:top-20">
                    <Editor variant={mode} design={design} api={api} selectedId={selectedId} onSelect={setSelectedId} />
                  </div>
                </div>
              </section>
            )}

            {/* ================= WORKSPACE 3: DOKUMEN PDF ================= */}
            {workspace === 'pdf' && (
              <section id="dokumen" className="section-anchor pt-5">
                <PdfStudio api={api} focusSheet={pdfFocusSheet} />
              </section>
            )}

            {/* ================= WORKSPACE 4: DATA & VERSI ================= */}
            {workspace === 'data' && (
              <section id="data" className="section-anchor pt-5">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div role="tablist" aria-label="Data & versi" className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-black/25 p-1">
                    {[
                      { id: 'compare' as const, label: 'Bandingkan Before–After', icon: <GitCompareArrows size={13} /> },
                      { id: 'quantity' as const, label: 'Rekap Kuantitas & Asumsi', icon: <Database size={13} /> },
                      { id: 'versions' as const, label: `Riwayat Versi (${api.versions.length})`, icon: <Layers size={13} /> },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={dataTab === tab.id}
                        onClick={() => setDataTab(tab.id)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-[12px] font-medium transition',
                          dataTab === tab.id ? 'bg-white/[0.1] text-white' : 'text-mist hover:text-white',
                        )}
                      >
                        {tab.icon}
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <SolidButton onClick={() => goWorkspace('pdf')} icon={<FileDown size={14} />}>
                    Buat PDF Perusahaan
                  </SolidButton>
                </div>

                {dataTab === 'compare' && (
                  <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_.6fr]">
                    <div className="grid min-w-0 gap-4 md:grid-cols-2">
                      {(['before', 'after'] as Variant[]).map((variant) => {
                        const dg = derive(designs[variant]);
                        return (
                          <div key={variant} className="min-w-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0d1517]">
                            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] px-4 py-3">
                              <span
                                className={cn(
                                  'rounded-full px-2.5 py-0.5 font-mono-tech text-[10px] font-bold uppercase',
                                  variant === 'before' ? 'bg-paper text-paperink' : 'bg-lime text-ink',
                                )}
                              >
                                {variant === 'before' ? 'Before · Existing' : 'After · Rencana'}
                              </span>
                              <span className="font-mono-tech text-[11px] text-mist-2">
                                {dg.totalWidth} × {dg.depth} cm
                              </span>
                            </div>
                            <div className="bg-paper">
                              <FloorPlan design={designs[variant]} compact selectedId={null} showDetailDims={false} />
                            </div>
                            <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] px-4 py-2.5">
                              <span className="text-[11.5px] text-mist-2">
                                {m2(dg.floorArea)} · {designs[variant].gensets.length} genset · {(designs[variant].apars ?? []).length} APAR
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setMode(variant);
                                  goWorkspace('plan');
                                }}
                                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-lime hover:underline"
                              >
                                Buka di editor <ArrowRight size={12} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="rounded-2xl border border-white/10 bg-[#0d1517] p-5">
                      <p className="font-mono-tech text-[10px] uppercase tracking-[0.1em] text-mist-2">Perubahan utama</p>
                      <h3 className="mt-1 text-[16px] font-semibold text-[#e8efe4]">Existing → Rencana</h3>
                      <div className="mt-4 space-y-3">
                        {[
                          { label: 'Lebar footprint', from: `${beforeG.totalWidth}`, to: `${afterG.totalWidth}`, unit: 'cm' },
                          { label: 'Luas lantai', from: m2(beforeG.floorArea), to: m2(afterG.floorArea), unit: '' },
                          { label: 'Jumlah genset', from: `${designs.before.gensets.length}`, to: `${designs.after.gensets.length}`, unit: 'unit' },
                          { label: 'Titik APAR', from: `${(designs.before.apars ?? []).length}`, to: `${(designs.after.apars ?? []).length}`, unit: 'titik' },
                          {
                            label: 'Atap perluasan',
                            from: '—',
                            to: afterG.canopy ? `datar ${Math.round(afterG.canopy.y)}` : '—',
                            unit: afterG.canopy ? 'cm' : '',
                          },
                          { label: 'Jarak pagar', from: `${designs.before.fence.gap}`, to: `${designs.after.fence.gap}`, unit: 'cm' },
                        ].map((row) => (
                          <div key={row.label} className="flex items-baseline justify-between gap-2 border-b border-white/[0.06] pb-2.5 last:border-b-0">
                            <span className="text-[12px] text-mist">{row.label}</span>
                            <span className="flex items-baseline gap-1.5 font-mono-tech text-[11.5px]">
                              <span className="text-mist-2">{row.from}</span>
                              <span className="text-mist-2">→</span>
                              <span className="font-semibold text-[#edf4e8]">{row.to}</span>
                              {row.unit && <span className="text-[10px] text-mist-2">{row.unit}</span>}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="mt-4 rounded-xl border border-amber/20 bg-amber/[0.05] p-3 text-[11.5px] leading-relaxed text-mist">
                        <b className="text-amber">Catatan tinjauan:</b> perluasan {afterG.ext} cm memindahkan batas pagar dan menambah{' '}
                        {m2(afterG.addedArea)} luas lantai. Periksa perhatian ruang servis genset terhadap posisi tiang pada panel{' '}
                        <button type="button" className="text-lime underline" onClick={() => { setSideTab('checks'); goWorkspace('plan'); }}>
                          Cek desain
                        </button>
                        .
                      </div>
                    </div>
                  </div>
                )}

                {dataTab === 'quantity' && (
                  <div className="space-y-5">
                    <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-[#0d1517] p-5 sm:grid-cols-4">
                      <StatBlock label="Lebar total after" value={String(afterG.totalWidth)} unit="cm" accent note={`before ${beforeG.totalWidth} cm`} />
                      <StatBlock label="Panjang" value={String(afterG.depth)} unit="cm" />
                      <StatBlock label="Luas lantai after" value={m2(afterG.floorArea)} note={`+${m2(afterG.addedArea)} perluasan`} />
                      <StatBlock label="Puncak atap" value={String(afterG.ridgeH)} unit="cm" note={`eave ${Math.round(afterG.eaveH)} cm`} />
                    </div>
                    <QuantityTable before={designs.before} after={designs.after} />
                    <div>
                      <h3 className="mb-3 text-[14px] font-semibold text-[#e6ede2]">Dasar survei & asumsi konsep</h3>
                      <ConceptNotes />
                    </div>
                  </div>
                )}

                {dataTab === 'versions' && <VersionsPanel api={api} />}
              </section>
            )}
          </main>

          {/* ================= FOOTER RINGKAS ================= */}
          <footer className="no-print border-t border-white/[0.08] bg-[#080e0f]">
            <div className="mx-auto flex max-w-[1480px] flex-col justify-between gap-3 px-4 py-5 sm:px-6 lg:flex-row lg:items-center lg:px-8">
              <p className="max-w-2xl text-[11.5px] leading-relaxed text-mist-2">
                <b className="text-mist">Rumah Genset Studio</b> · Dokumen tata letak konsep untuk koordinasi internal. Verifikasi ukuran
                lapangan, manual pabrikan genset, kajian K3/HSE, dan perhitungan struktur wajib dilakukan sebelum pelaksanaan.
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono-tech text-[10px] text-mist-2">
                <span><kbd className="text-mist">1–4</kbd> ruang kerja</span>
                <span><kbd className="text-mist">B/A</kbd> skenario</span>
                <span><kbd className="text-mist">V</kbd> banding</span>
                <span><kbd className="text-mist">Ctrl+S</kbd> simpan versi</span>
              </div>
            </div>
          </footer>
          <ActionToast action={api.lastAction} />
        </div>
      </div>

      {printMounted && (
        <PrintPlan
          design={api.designs[api.pdfSettings.variant]}
          meta={api.projectMeta}
          settings={api.pdfSettings}
        />
      )}
    </>
  );
}

function MetricCard({
  label,
  value,
  unit,
  note,
  onClick,
}: {
  label: string;
  value: string;
  unit?: string;
  note?: string;
  onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      {...(onClick ? { type: 'button' as const, onClick } : {})}
      className={cn(
        'rounded-xl border border-white/[0.08] bg-[#0d1517]/90 p-3 text-left',
        onClick && 'transition hover:border-lime/30 hover:bg-[#111b1d]',
      )}
    >
      <span className="block truncate text-[10.5px] font-medium uppercase tracking-[0.06em] text-mist-2">{label}</span>
      <p className="mt-1.5 flex items-baseline gap-1.5 font-display text-[18px] font-semibold leading-none text-[#eef3e9]">
        {value}
        {unit && <span className="text-[11px] font-normal text-mist-2">{unit}</span>}
      </p>
      {note && <span className="mt-1.5 block truncate text-[11px] text-mist-2">{note}</span>}
    </Tag>
  );
}
