import { useCallback, useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Database,
  GitCompareArrows,
  PencilRuler,
  Ruler,
  ShieldCheck,
  X,
} from 'lucide-react';
import Header from './components/Header';
import { FloorPlan } from './components/plan/FloorPlan';
import { PrintPlan } from './components/plan/PrintPlan';
import { BackElevation, CrossSection, FrontElevation, LeftElevation, RightElevation } from './components/plan/Elevations';
import { Viewer3D, type PovRequest } from './components/three/Viewer3D';
import { Editor } from './components/Editor';
import { ConceptNotes, QuantityTable } from './components/ConceptNotes';
import { DesignChecks } from './components/DesignChecks';
import { InlineSaveStatus, VersionsPanel } from './components/SavePanel';
import { PdfStudio } from './components/pdf/PdfStudio';
import { HelpPopover, ModeSwitch, StatBlock } from './components/ui';
import { useDesigns, type DesignsApi } from './hooks/useDesigns';
import { derive, m2 } from './lib/geometry';
import { aparDoorDistance, checkDesign, summarizeChecks } from './lib/checks';
import { REQUEST_PRINT_EVENT } from './lib/printSheets';
import type { PlanLayer, POV, SheetId, Variant, ViewOptions, WorkspaceId } from './types';
import { cn } from './utils/cn';

const DEFAULT_OPTS: ViewOptions = {
  showDimensions: true,
  showLabels: false,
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

const PLAN_TABS: { id: PlanLayer; label: string; short: string; section: string | null }[] = [
  { id: 'all', label: 'Denah Umum', short: 'Denah', section: '01' },
  { id: 'genset', label: 'Tata Letak Genset', short: 'Genset', section: '03' },
  { id: 'apar', label: 'Tata Letak APAR', short: 'APAR', section: '04' },
  { id: 'elevations', label: 'Tampak & Potongan', short: 'Tampak', section: null },
];

const LAYER_TO_SHEET: Record<PlanLayer, SheetId> = {
  all: 'floorplan',
  genset: 'genset',
  apar: 'apar',
  elevations: 'elevationsFb',
};

const HELP_ITEMS: Record<PlanLayer, { title: string; items: string[] }> = {
  all: {
    title: 'Denah Umum',
    items: [
      'Klik objek untuk melihat ukuran dan membuka bagian editor terkait.',
      'Tarik genset, tiang, atau APAR untuk memindahkannya (kelipatan 5 cm).',
      'Gunakan Bandingkan (V) untuk melihat Before dan After berdampingan.',
    ],
  },
  genset: {
    title: 'Tata Letak Genset',
    items: [
      'Garis putus-putus biru menandai target zona servis di sekeliling unit.',
      'Tarik unit genset atau atur as X/Z presisi di panel Ukuran & Posisi.',
      'Jarak bebas minimum diperiksa otomatis di tab Cek desain.',
    ],
  },
  apar: {
    title: 'Tata Letak APAR',
    items: [
      'Tarik simbol merah untuk mengatur titik pemasangan APAR.',
      'Garis hijau menunjukkan jalur akses menuju pintu keluar.',
      'Media, kapasitas, dan tinggi pegangan diatur di bagian 04 editor.',
    ],
  },
  elevations: {
    title: 'Tampak & Potongan',
    items: [
      'Seluruh tampak dan potongan A-A mengikuti ukuran skenario aktif.',
      'Untuk lembar berskala ISO lengkap dengan kop, gunakan tombol Buat PDF.',
    ],
  },
};

function ActionToast({ action }: { action: DesignsApi['lastAction'] }) {
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    if (!action) return;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), 3200);
    return () => window.clearTimeout(timer);
  }, [action]);

  if (!action || !visible) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'no-print rise-in fixed bottom-4 right-4 z-[70] flex max-w-[calc(100vw-2rem)] items-center gap-2.5 rounded-[10px] border px-4 py-3 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.95)] backdrop-blur-xl',
        action.tone === 'warn'
          ? 'border-amber/35 bg-[#241a10]/95 text-amber'
          : 'border-white/15 bg-[#0e1618]/95 text-[#e8efe4]',
      )}
    >
      <span className={cn('h-2 w-2 shrink-0 rounded-full', action.tone === 'warn' ? 'bg-amber' : 'bg-lime')} />
      <span className="text-[12px] font-medium">{action.text}</span>
    </div>
  );
}

export default function App() {
  const api = useDesigns();
  const { designs, updatePdfSettings, saveVersion, activeVersionId } = api;

  const initialRoute = useMemo(() => {
    if (typeof window === 'undefined') return { workspace: 'plan' as WorkspaceId };
    return HASH_TO_WORKSPACE[window.location.hash] ?? { workspace: 'plan' as WorkspaceId };
  }, []);

  const [workspace, setWorkspace] = useState<WorkspaceId>(initialRoute.workspace);
  const [dataTab, setDataTab] = useState<DataTab>(initialRoute.dataTab ?? 'compare');
  const [mode, setModeState] = useState<Variant>('after');
  const [planLayer, setPlanLayer] = useState<PlanLayer>('all');
  const [sideTab, setSideTab] = useState<SideTab>('edit');
  const [compare, setCompare] = useState(false);
  const [showDetailDims, setShowDetailDims] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pov, setPov] = useState<PovRequest>({ pov: 'iso', n: 0 });
  const [opts, setOpts] = useState<ViewOptions>(DEFAULT_OPTS);
  const [pdfFocusSheet, setPdfFocusSheet] = useState<SheetId | null>(null);
  const [printMounted, setPrintMounted] = useState(false);
  const [presentMode, setPresentMode] = useState(() => {
    try {
      return localStorage.getItem('rumah-genset.ui.presentasi.v1') === '1';
    } catch {
      return false;
    }
  });

  const changeMode = useCallback(
    (next: Variant) => {
      setModeState(next);
      updatePdfSettings({ variant: next });
    },
    [updatePdfSettings],
  );

  const togglePresent = useCallback(() => {
    setPresentMode((value) => {
      const next = !value;
      try {
        localStorage.setItem('rumah-genset.ui.presentasi.v1', next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const design = designs[mode];
  const g = derive(design);
  const beforeG = derive(designs.before);
  const afterG = derive(designs.after);
  const checks = useMemo(() => checkDesign(design), [design]);
  const checkSummary = useMemo(() => summarizeChecks(checks), [checks]);
  const apars = design.apars ?? [];

  const goWorkspace = useCallback(
    (next: WorkspaceId, nextDataTab?: DataTab) => {
      if (next === 'pdf') {
        updatePdfSettings({ variant: mode });
        if (workspace === 'plan') setPdfFocusSheet(LAYER_TO_SHEET[planLayer]);
      }
      setWorkspace(next);
      if (nextDataTab) setDataTab(nextDataTab);
      const hash =
        next === 'data' && nextDataTab === 'versions'
          ? '#riwayat'
          : next === 'data' && nextDataTab === 'compare'
            ? '#banding'
            : WORKSPACE_HASH[next];
      try {
        window.history.replaceState(null, '', hash);
      } catch {
        /* ignore */
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [mode, planLayer, updatePdfSettings, workspace],
  );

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
        label: `${column.label} · ${column.isNew ? 'Tiang baru' : 'Tiang existing'}`,
        meta: `Tiang · ${column.size}×${column.size} cm`,
        dims: [
          { label: 'As X', value: `${column.x} cm` },
          { label: 'As Z', value: `${column.z} cm` },
          { label: 'Penampang', value: `${column.size}×${column.size}` },
        ],
      };
    }
    const genset = design.gensets.find((item) => item.id === selectedId);
    if (genset) {
      return {
        label: `${genset.label} · ${genset.isNew ? 'Genset baru' : 'Existing'}`,
        meta: `${genset.w} × ${genset.d} × ${genset.h} cm`,
        dims: [
          { label: 'Kiri', value: `${genset.x} cm` },
          { label: 'Kanan', value: `${g.totalWidth - genset.x - genset.w} cm` },
          { label: 'Belakang', value: `${genset.z} cm` },
          { label: 'Depan', value: `${g.depth - genset.z - genset.d} cm` },
        ],
      };
    }
    const apar = apars.find((item) => item.id === selectedId);
    if (apar) {
      return {
        label: `${apar.label} · ${apar.media === 'CO2' ? 'CO₂' : 'ABC'} ${apar.capacityKg} kg`,
        meta: `Pegangan ${apar.mountHeight} cm dari lantai`,
        dims: [
          { label: 'As X', value: `${apar.x} cm` },
          { label: 'As Z', value: `${apar.z} cm` },
          { label: 'Tinggi', value: `${apar.mountHeight} cm` },
          { label: 'Ke pintu', value: `${aparDoorDistance(design, apar, g)} cm` },
        ],
      };
    }

    const pseudo: Record<string, { label: string; meta: string; dims: { label: string; value: string }[] }> = {
      roof: {
        label: 'Atap pelana utama',
        meta: `Kemiringan ${g.pitchDeg.toFixed(1)}° · tritisan ${design.overhang} cm`,
        dims: [
          { label: 'Puncak', value: `${g.ridgeH} cm` },
          { label: 'Eave', value: `${Math.round(g.eaveH)} cm` },
          { label: 'Luas atap', value: m2(g.roofArea) },
        ],
      },
      canopy: {
        label: 'Atap datar perluasan',
        meta: g.canopy ? `Lebar ${Math.round(g.canopy.len)} cm` : 'Tidak aktif',
        dims: [
          { label: 'Tinggi', value: `${Math.round(g.canopy?.y ?? 0)} cm` },
          { label: 'Luas', value: m2(g.canopy?.area ?? 0) },
          { label: 'Ke eave', value: `${Math.round(g.eaveH - (g.canopy?.y ?? 0))} cm` },
        ],
      },
      walls: {
        label: 'Dinding & ventilasi',
        meta: `${g.walls.length} segmen dinding`,
        dims: [
          { label: 'Tinggi', value: `${design.wallHeight} cm` },
          { label: 'Luas', value: m2(g.wallArea) },
          { label: 'Perluasan', value: `${Math.round(g.canopy?.wallH ?? g.wallH)} cm` },
        ],
      },
      door: {
        label: 'Pintu utama',
        meta: `Dinding ${design.door.wall} · buka ke luar`,
        dims: [
          { label: 'Lebar', value: `${design.door.width} cm` },
          { label: 'Tinggi', value: `${design.door.height} cm` },
          { label: 'Offset', value: `${design.door.offset} cm` },
        ],
      },
      fence: {
        label: 'Pagar sisi kiri',
        meta: design.fence.visible ? 'Tampil sebagai konteks tapak' : 'Disembunyikan',
        dims: [
          { label: 'Tinggi', value: `${design.fence.height} cm` },
          { label: 'Jarak', value: `${design.fence.gap} cm` },
          { label: 'Panjang', value: `${design.depth} cm` },
        ],
      },
      site: {
        label: 'Tapak & slab',
        meta: `${g.totalWidth} × ${g.depth} cm`,
        dims: [
          { label: 'Lantai', value: m2(g.floorArea) },
          { label: 'Tambahan', value: m2(g.addedArea) },
          { label: 'Tiang', value: `${design.columns.length} bh` },
        ],
      },
    };
    return pseudo[selectedId] ?? null;
  }, [selectedId, design, g, apars]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        saveVersion(undefined, activeVersionId);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === '1') goWorkspace('plan');
      else if (key === '2') goWorkspace('model');
      else if (key === '3') goWorkspace('pdf');
      else if (key === '4') goWorkspace('data');
      else if (key === 'b') changeMode('before');
      else if (key === 'a') changeMode('after');
      else if (key === 'v' && workspace === 'plan' && planLayer !== 'elevations') setCompare((value) => !value);
      else if (key === 'p' && (workspace === 'plan' || workspace === 'model')) togglePresent();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeVersionId, changeMode, goWorkspace, planLayer, saveVersion, togglePresent, workspace]);

  const goPov = (next: POV) => setPov((request) => ({ pov: next, n: request.n + 1 }));
  const toggleOpt = (key: keyof ViewOptions) => setOpts((options) => ({ ...options, [key]: !options[key] }));

  const openChecks = () => {
    setSideTab('checks');
    setPresentMode(false);
    if (workspace !== 'plan') goWorkspace('plan');
  };

  const activePlanTab = PLAN_TABS.find((t) => t.id === planLayer) ?? PLAN_TABS[0];
  const help = HELP_ITEMS[planLayer];

  return (
    <>
      <div className="app-shell relative min-h-screen overflow-x-hidden bg-ink text-[#edf2ea]">
        <div className="relative z-[1]">
          <Header
            workspace={workspace}
            onWorkspace={(w) => goWorkspace(w)}
            issueCount={{ errors: checkSummary.errors, warns: checkSummary.warns }}
            presentMode={presentMode}
            onTogglePresent={togglePresent}
          />

          <main className="mx-auto max-w-[1400px] px-4 pb-10 sm:px-6 lg:px-8">
            {/* ================= BARIS PROYEK RINGKAS (±80 px) ================= */}
            <section className="border-b border-white/[0.08] py-2.5">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <h1 className="truncate font-display text-[20px] font-semibold leading-7 tracking-[-0.02em] text-[#f3f7ef]">
                    {api.projectMeta.projectName}
                  </h1>
                  <p className="truncate text-[11.5px] text-mist-2">
                    {api.projectMeta.company} · {api.projectMeta.documentNo} · Rev {api.projectMeta.revision}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <InlineSaveStatus api={api} />
                  <ModeSwitch mode={mode} onChange={changeMode} compact />
                </div>
              </div>

              {/* Satu strip fakta inline — tanpa 5 kotak metrik */}
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] leading-5 text-mist">
                <span className="font-mono-tech text-[#dfe7da]">{g.totalWidth} × {g.depth} cm</span>
                <Sep />
                <span>{m2(g.floorArea)}</span>
                <Sep />
                <span>{design.gensets.length} genset</span>
                <Sep />
                <span>{apars.length} APAR</span>
                <Sep />
                <button
                  type="button"
                  onClick={openChecks}
                  className={cn(
                    'inline-flex items-center gap-1.5 font-medium transition hover:underline',
                    checkSummary.errors > 0 ? 'text-rust' : checkSummary.warns > 0 ? 'text-amber' : 'text-mist',
                  )}
                >
                  {checkSummary.errors > 0 || checkSummary.warns > 0 ? (
                    <AlertTriangle size={12} />
                  ) : (
                    <CheckCircle2 size={12} className="text-lime" />
                  )}
                  {checkSummary.errors > 0
                    ? `${checkSummary.errors} error · ${checkSummary.warns} perhatian`
                    : checkSummary.warns > 0
                      ? `${checkSummary.warns} perhatian desain`
                      : 'Parameter konsep terpenuhi'}
                </button>
              </div>
            </section>

            {/* ================= 1 · TATA LETAK ================= */}
            {workspace === 'plan' && (
              <section id="denah" className="section-anchor pt-2.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div role="tablist" aria-label="Jenis gambar 2D" className="no-scrollbar flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[10px] border border-white/[0.08] bg-control p-1">
                    {PLAN_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={planLayer === tab.id}
                        title={tab.label}
                        onClick={() => {
                          setPlanLayer(tab.id);
                          setSelectedId(null);
                          if (tab.section) setSideTab('edit');
                        }}
                        className={cn(
                          'shrink-0 rounded-[10px] px-3 py-1.5 text-[12px] font-medium transition',
                          planLayer === tab.id ? 'bg-white/[0.1] text-white' : 'text-mist hover:text-white',
                        )}
                      >
                        <span className="sm:hidden">{tab.short}</span>
                        <span className="hidden sm:inline">{tab.label}</span>
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1">
                    {planLayer !== 'elevations' && (
                      <>
                        <QuietToggle active={compare} onClick={() => setCompare((v) => !v)} icon={<GitCompareArrows size={13} />} label="Bandingkan" />
                        {!presentMode && (
                          <>
                            <QuietToggle active={showDetailDims} onClick={() => setShowDetailDims((v) => !v)} icon={<Ruler size={13} />} label="Dimensi" />
                          </>
                        )}
                      </>
                    )}
                  </div>
                </div>

                {planLayer !== 'elevations' ? (
                  <div className={cn('plan-stage grid items-start gap-4', compare && 'is-compare', presentMode && 'is-present', !presentMode && 'xl:grid-cols-[minmax(0,1fr)_340px]')}>
                    <div className="surface-card min-w-0 overflow-hidden">
                      <div className={cn('grid bg-paper', compare && 'lg:grid-cols-2')}>
                        {(compare ? (['before', 'after'] as Variant[]) : [mode]).map((variant) => (
                          <div
                            key={variant}
                            className={cn('min-w-0', compare && 'border-b border-white/10 lg:border-b-0 lg:border-r lg:last:border-r-0')}
                          >
                            {compare && (
                              <div className="flex items-center justify-between gap-2 border-b border-black/10 bg-[#e3e4d8] px-3 py-1.5 text-[11.5px] font-medium text-paperink">
                                <span>{variant === 'before' ? 'Before · Existing' : 'After · Rencana'}</span>
                                {mode !== variant && (
                                  <button type="button" onClick={() => changeMode(variant)} className="underline">
                                    Jadikan aktif
                                  </button>
                                )}
                              </div>
                            )}
                            <FloorPlan
                              design={designs[variant]}
                              layer={planLayer}
                              onChange={
                                presentMode
                                  ? undefined
                                  : (next) => {
                                      if (mode !== variant) changeMode(variant);
                                      api.update(variant, () => next);
                                    }
                              }
                              selectedId={selectedId}
                              onSelect={(id) => {
                                setSelectedId(id);
                                if (id && compare) changeMode(variant);
                              }}
                              showDetailDims={showDetailDims && !compare}
                              compact={compare}
                              fitViewport={!compare}
                            />
                          </div>
                        ))}
                      </div>

                      {/* Satu strip tipis: seleksi ATAU legenda kontekstual */}
                      <div className="flex min-h-[42px] flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] px-4 py-2">
                        {selection ? (
                          <>
                            <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                              <span className="text-[12px] font-medium text-[#edf4e8]">{selection.label}</span>
                              {selection.dims.slice(0, 3).map((dim) => (
                                <span key={dim.label} className="font-mono-tech text-[11.5px] text-mist-2">
                                  {dim.label} <span className="text-[#dfe7da]">{dim.value}</span>
                                </span>
                              ))}
                            </div>
                            <div className="flex items-center gap-2">
                              {presentMode && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPresentMode(false);
                                    setSideTab('edit');
                                  }}
                                  className="inline-flex items-center gap-1 text-[11.5px] text-[#dfe7da] hover:underline"
                                >
                                  <PencilRuler size={12} /> Edit
                                </button>
                              )}
                              <button
                                type="button"
                                aria-label="Tutup pilihan"
                                onClick={() => setSelectedId(null)}
                                className="rounded-[10px] p-1 text-mist-2 hover:bg-white/10 hover:text-white"
                              >
                                <X size={13} />
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <PlanLegend layer={planLayer} />
                            {!presentMode && <HelpPopover title={help.title} items={help.items} />}
                          </>
                        )}
                      </div>
                    </div>

                    {!presentMode && (
                      <div className="plan-side flex min-w-0 flex-col">
                        <div className="mb-2.5 grid shrink-0 grid-cols-2 gap-1 rounded-[10px] border border-white/[0.08] bg-control p-1">
                          <button
                            type="button"
                            onClick={() => setSideTab('edit')}
                            className={cn(
                              'inline-flex items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-[12px] font-medium transition',
                              sideTab === 'edit' ? 'bg-white/[0.1] text-white' : 'text-mist hover:text-white',
                            )}
                          >
                            <PencilRuler size={13} /> Ukuran
                          </button>
                          <button
                            type="button"
                            onClick={() => setSideTab('checks')}
                            className={cn(
                              'inline-flex items-center justify-center gap-1.5 rounded-[10px] py-1.5 text-[12px] font-medium transition',
                              sideTab === 'checks' ? 'bg-white/[0.1] text-white' : 'text-mist hover:text-white',
                            )}
                          >
                            <ShieldCheck size={13} /> Cek desain
                            {checkSummary.issues.length > 0 && (
                              <span className={cn('font-mono-tech text-[11px]', checkSummary.errors > 0 ? 'text-rust' : 'text-amber')}>
                                ({checkSummary.issues.length})
                              </span>
                            )}
                          </button>
                        </div>

                        <div className="min-h-0 flex-1 [&>*]:h-full">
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
                          <DesignChecks
                            design={design}
                            variant={mode}
                            onSelect={(id) => {
                              setSelectedId(id);
                              setSideTab('edit');
                            }}
                          />
                        )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid gap-4 xl:grid-cols-2">
                    <FrontElevation design={design} />
                    <BackElevation design={design} />
                    <LeftElevation design={design} />
                    <RightElevation design={design} />
                    <div className="xl:col-span-2">
                      <CrossSection design={design} />
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* ================= 2 · MODEL 3D ================= */}
            {workspace === 'model' && (
              <section id="model" className="section-anchor pt-4">
                <div className={cn('grid items-start gap-4', !presentMode && 'xl:grid-cols-[minmax(0,1fr)_340px]')}>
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
                    present={presentMode}
                    onSelect={setSelectedId}
                    selection={selection ? { title: selection.label, meta: selection.meta, dims: selection.dims } : null}
                    editorSlot={
                      presentMode ? undefined : (
                        <Editor
                          surface="dock"
                          variant={mode}
                          design={design}
                          api={api}
                          selectedId={selectedId}
                          onSelect={setSelectedId}
                        />
                      )
                    }
                  />
                  {!presentMode && (
                    <Editor variant={mode} design={design} api={api} selectedId={selectedId} onSelect={setSelectedId} />
                  )}
                </div>
              </section>
            )}

            {/* ================= 3 · DOKUMEN PDF ================= */}
            {workspace === 'pdf' && (
              <section id="dokumen" className="section-anchor pt-4">
                <PdfStudio api={api} focusSheet={pdfFocusSheet} />
              </section>
            )}

            {/* ================= 4 · DATA & VERSI ================= */}
            {workspace === 'data' && (
              <section id="data" className="section-anchor pt-4">
                <div role="tablist" aria-label="Data & versi" className="no-scrollbar mb-4 flex max-w-full items-center gap-0.5 overflow-x-auto rounded-[10px] border border-white/[0.08] bg-control p-1 sm:inline-flex">
                  {[
                    { id: 'compare' as const, label: 'Perbandingan' },
                    { id: 'quantity' as const, label: 'Kuantitas & Catatan' },
                    { id: 'versions' as const, label: `Versi & Cadangan (${api.versions.length})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={dataTab === tab.id}
                      onClick={() => setDataTab(tab.id)}
                      className={cn(
                        'shrink-0 rounded-[10px] px-3 py-1.5 text-[12px] font-medium transition',
                        dataTab === tab.id ? 'bg-white/[0.1] text-white' : 'text-mist hover:text-white',
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {dataTab === 'compare' && (
                  <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
                    <div className="surface-card grid min-w-0 overflow-hidden bg-paper md:grid-cols-2">
                      {(['before', 'after'] as Variant[]).map((variant) => (
                        <div key={variant} className="min-w-0 border-b border-black/10 md:border-b-0 md:border-r md:last:border-r-0">
                          <div className="flex items-center justify-between gap-2 border-b border-black/10 bg-[#e3e4d8] px-4 py-2 text-[12px] font-medium text-paperink">
                            <span>{variant === 'before' ? 'Before · Existing' : 'After · Rencana'}</span>
                            <button
                              type="button"
                              onClick={() => {
                                changeMode(variant);
                                goWorkspace('plan');
                              }}
                              className="inline-flex items-center gap-1 text-[11.5px] underline"
                            >
                              Buka <ArrowRight size={11} />
                            </button>
                          </div>
                          <FloorPlan design={designs[variant]} compact selectedId={null} showDetailDims={false} />
                        </div>
                      ))}
                    </div>

                    <div className="surface-card p-4">
                      <h3 className="text-[13px] font-semibold text-[#e8efe4]">Perubahan utama</h3>
                      <div className="mt-3 space-y-2.5">
                        {[
                          { label: 'Lebar footprint', from: `${beforeG.totalWidth}`, to: `${afterG.totalWidth}`, unit: 'cm' },
                          { label: 'Luas lantai', from: m2(beforeG.floorArea), to: m2(afterG.floorArea), unit: '' },
                          { label: 'Genset', from: `${designs.before.gensets.length}`, to: `${designs.after.gensets.length}`, unit: 'unit' },
                          { label: 'Titik APAR', from: `${(designs.before.apars ?? []).length}`, to: `${(designs.after.apars ?? []).length}`, unit: 'titik' },
                          {
                            label: 'Atap perluasan',
                            from: '—',
                            to: afterG.canopy ? `Datar ${Math.round(afterG.canopy.y)}` : '—',
                            unit: afterG.canopy ? 'cm' : '',
                          },
                          { label: 'Jarak pagar', from: `${designs.before.fence.gap}`, to: `${designs.after.fence.gap}`, unit: 'cm' },
                        ].map((row) => (
                          <div key={row.label} className="flex items-baseline justify-between gap-2 border-b border-white/[0.06] pb-2 last:border-b-0 last:pb-0">
                            <span className="text-[12px] text-mist">{row.label}</span>
                            <span className="flex items-baseline gap-1.5 font-mono-tech text-[11.5px]">
                              <span className="text-mist-2">{row.from}</span>
                              <span className="text-mist-2">→</span>
                              <span className="font-semibold text-[#edf4e8]">{row.to}</span>
                              {row.unit && <span className="text-[10.5px] text-mist-2">{row.unit}</span>}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {dataTab === 'quantity' && (
                  <div className="space-y-4">
                    <div className="surface-card grid grid-cols-2 gap-4 p-4 sm:grid-cols-4">
                      <StatBlock label="Lebar after" value={String(afterG.totalWidth)} unit="cm" note={`Before ${beforeG.totalWidth} cm`} />
                      <StatBlock label="Panjang" value={String(afterG.depth)} unit="cm" />
                      <StatBlock label="Lantai after" value={m2(afterG.floorArea)} note={`+${m2(afterG.addedArea)} perluasan`} />
                      <StatBlock label="Puncak atap" value={String(afterG.ridgeH)} unit="cm" note={`Eave ${Math.round(afterG.eaveH)} cm`} />
                    </div>

                    <QuantityTable before={designs.before} after={designs.after} />

                    <div className="surface-card p-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <h3 className="text-[13px] font-semibold text-[#e8efe4]">Catatan desain (lembar R-01)</h3>
                        <span className="text-[11px] text-mist-2">1 baris = 1 poin · maks. 4 poin tercetak</span>
                      </div>
                      <div className="grid gap-3 md:grid-cols-2">
                        {(['before', 'after'] as Variant[]).map((variant) => (
                          <label key={variant} className="block">
                            <span className="mb-1.5 block text-[11.5px] font-medium text-mist">
                              {variant === 'before' ? 'Before · Existing' : 'After · Rencana'}
                            </span>
                            <textarea
                              value={designs[variant].notes.join('\n')}
                              onChange={(e) => api.patch(variant, { notes: e.target.value.split('\n') })}
                              rows={4}
                              className="control-field w-full px-3 py-2 text-[12px] leading-relaxed text-[#dfe7dd]"
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <details className="surface-card group p-4">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[13px] font-semibold text-[#e8efe4]">
                        <span className="inline-flex items-center gap-2">
                          <Database size={14} className="text-mist-2" /> Dasar survei & asumsi lapangan
                        </span>
                        <ChevronDown size={15} className="text-mist-2 transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="mt-4">
                        <ConceptNotes />
                      </div>
                    </details>
                  </div>
                )}

                {dataTab === 'versions' && <VersionsPanel api={api} variant={mode} />}
              </section>
            )}
          </main>

          <footer className="no-print mt-6 border-t border-white/[0.07]">
            <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-2 px-4 py-4 text-[11.5px] text-mist-2 sm:px-6 lg:px-8">
              <span>Dokumen konsep untuk koordinasi — wajib verifikasi lapangan, manual pabrikan, struktur & K3/HSE.</span>
              <span className="hidden font-mono-tech text-[11px] md:inline">1–4 ruang kerja · B/A skenario · P presentasi · Ctrl+S versi</span>
            </div>
          </footer>
          <ActionToast action={api.lastAction} />
        </div>
      </div>

      {printMounted && (
        <PrintPlan design={api.designs[api.pdfSettings.variant]} meta={api.projectMeta} settings={api.pdfSettings} />
      )}
    </>
  );
}

function Sep() {
  return <span className="text-mist-2/50">·</span>;
}

function QuietToggle({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        'inline-flex h-8 items-center gap-1.5 rounded-[10px] border px-2.5 text-[12px] transition',
        active ? 'border-white/25 bg-white/[0.08] text-white' : 'border-transparent text-mist hover:border-white/10 hover:text-white',
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function PlanLegend({ layer }: { layer: PlanLayer }) {
  if (layer === 'apar') {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-mist-2">
        <LegendItem swatch={<span className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-[#c62828] text-[8px] font-bold text-white">A</span>} label="Titik APAR" />
        <LegendItem swatch={<span className="h-0.5 w-4 border-t-2 border-dashed border-[#7ac889]" />} label="Jalur akses ke pintu" />
      </div>
    );
  }
  if (layer === 'genset') {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-mist-2">
        <LegendItem swatch={<span className="h-3 w-3 rounded-[2px] border border-[#9c7a2e] bg-[#efe3b5]" />} label="Genset baru" />
        <LegendItem swatch={<span className="h-3 w-3 rounded-[2px] border border-[#4f6b43] bg-[#dfe8d5]" />} label="Genset existing" />
        <LegendItem swatch={<span className="h-0.5 w-4 border-t-2 border-dashed border-[#7ec8d8]" />} label="Target zona servis" />
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11.5px] text-mist-2">
      <LegendItem swatch={<span className="h-3 w-3 rounded-[2px] bg-[#26312b]" />} label="Existing" />
      <LegendItem swatch={<span className="h-3 w-3 rounded-[2px] bg-[#a8612b]" />} label="Baru / perluasan" />
      <LegendItem swatch={<span className="h-3 w-3 rounded-full bg-[#c62828]" />} label="APAR" />
    </div>
  );
}

function LegendItem({ swatch, label }: { swatch: React.ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {swatch}
      {label}
    </span>
  );
}
