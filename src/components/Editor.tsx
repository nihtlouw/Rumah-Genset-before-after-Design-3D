import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Download, Flame, Minus, PencilRuler, Plus, Trash2, Upload, X } from 'lucide-react';
import type { AparMedia, Design, Variant, WallMaterial, WallSide } from '../types';
import type { DesignsApi } from '../hooks/useDesigns';
import { MATERIAL_LABEL } from '../data/defaults';
import { derive } from '../lib/geometry';
import { aparDoorDistance, gensetClearances } from '../lib/checks';
import { NumberField, ResetButton, ToggleRow } from './ui';
import { cn } from '../utils/cn';

interface SectionMeta {
  id: string;
  index: string;
  title: string;
  summary: string;
  body: ReactNode;
}

function SectionShell({
  index,
  title,
  summary,
  open,
  onToggle,
  children,
  isLast,
}: {
  index: string;
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
  isLast?: boolean;
}) {
  return (
    <div className={cn('border-b border-white/[0.07]', isLast && 'border-b-0')}>
      <h3>
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className={cn(
            'group flex w-full items-center gap-3 px-4 py-3 text-left transition',
            open ? 'bg-lime/[0.06]' : 'hover:bg-white/[0.03]',
          )}
        >
          <span
            className={cn(
              'flex h-6 w-6 shrink-0 items-center justify-center rounded-md border font-mono-tech text-[11.5px] transition',
              open ? 'border-lime/40 bg-lime/15 text-lime' : 'border-white/10 bg-white/[0.03] text-mist-2',
            )}
          >
            {index}
          </span>
          <span className="min-w-0 flex-1">
            <span className={cn('block truncate text-[12.5px] font-medium', open ? 'text-[#eef4e9]' : 'text-[#d3dcd0]')}>
              {title}
            </span>
            {!open && summary ? (
              <span className="mt-0.5 block truncate text-[10.5px] text-mist-2">{summary}</span>
            ) : null}
          </span>
          <ChevronDown
            size={14}
            className={cn('shrink-0 transition-transform duration-200', open ? 'rotate-180 text-lime' : 'text-mist-2')}
          />
        </button>
      </h3>
      {open ? <div className="rise-in px-4 pb-4 pt-0.5">{children}</div> : null}
    </div>
  );
}

function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex flex-col gap-1.5 border-b border-white/[0.06] py-2.5 last:border-b-0">
      <span className="text-[11.5px] font-medium text-[#c5cfc8]">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-[12px] text-white outline-none transition focus:border-lime/60 focus:ring-1 focus:ring-lime/20"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} className="bg-[#10181a] text-white">
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

const ICON_INPUT =
  'rounded-md border border-white/10 bg-black/40 px-1.5 py-1.5 text-right font-mono-tech text-[11px] text-white outline-none transition focus:border-lime/60 focus:ring-1 focus:ring-lime/20';

const MATERIALS: { value: WallMaterial; label: string }[] = (['spandek', 'triplek', 'bata'] as WallMaterial[]).map((m) => ({
  value: m,
  label: MATERIAL_LABEL[m],
}));

const WALLS: { value: WallSide; label: string }[] = [
  { value: 'front', label: 'Depan' },
  { value: 'back', label: 'Belakang' },
  { value: 'left', label: 'Kiri' },
  { value: 'right', label: 'Kanan' },
];

const APAR_MEDIA: { value: AparMedia; label: string }[] = [
  { value: 'ABC Powder', label: 'ABC Dry Chemical Powder (umum)' },
  { value: 'CO2', label: 'CO2 / Karbon Dioksida (listrik & panel)' },
];

const SECTION_KEYS = ['01', '02', '03', '04', '05', '06', '07'] as const;

export function Editor({
  variant,
  design,
  api,
  selectedId,
  onSelect,
  surface = 'panel',
  onClose,
  requestedSection,
}: {
  variant: Variant;
  design: Design;
  api: DesignsApi;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** 'panel' = kolom kanan, 'dock' = panel mengambang di layar penuh */
  surface?: 'panel' | 'dock';
  onClose?: () => void;
  /** buka bagian tertentu saat pengguna berpindah mode denah (mis. APAR -> '04') */
  requestedSection?: string | null;
}) {
  const g = derive(design);
  const apars = design.apars ?? [];
  const set = (p: Partial<Design>) => api.patch(variant, p);
  const upd = (fn: (d: Design) => Design) => api.update(variant, fn);
  const [activeGenset, setActiveGenset] = useState(design.gensets[0]?.id ?? '');
  const [activeApar, setActiveApar] = useState(apars[0]?.id ?? '');
  const [openSection, setOpenSection] = useState<string>('01');
  const [allOpen, setAllOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const idPrefix = surface === 'dock' ? 'dock-' : 'panel-';

  useEffect(() => {
    if (!design.gensets.some((unit) => unit.id === activeGenset)) {
      setActiveGenset(design.gensets[0]?.id ?? '');
    }
  }, [design.gensets, activeGenset]);

  useEffect(() => {
    if (!apars.some((unit) => unit.id === activeApar)) {
      setActiveApar(apars[0]?.id ?? '');
    }
  }, [apars, activeApar]);

  // Klik elemen di denah / 3D langsung membuka bagian editor yang relevan.
  useEffect(() => {
    if (!selectedId) return;
    let section: string | null = null;
    if (design.gensets.some((u) => u.id === selectedId)) {
      setActiveGenset(selectedId);
      section = '03';
    } else if (apars.some((u) => u.id === selectedId)) {
      setActiveApar(selectedId);
      section = '04';
    } else if (design.columns.some((c) => c.id === selectedId)) {
      section = '05';
    } else if (selectedId === 'door' || selectedId === 'fence') {
      section = '06';
    } else if (selectedId === 'canopy') {
      section = '02';
    } else if (['roof', 'walls', 'site'].includes(selectedId)) {
      section = '01';
    }
    if (section) {
      setAllOpen(false);
      setOpenSection(section);
    }
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!requestedSection) return;
    setAllOpen(false);
    setOpenSection(requestedSection);
  }, [requestedSection]);

  const genset = design.gensets.find((unit) => unit.id === activeGenset) ?? design.gensets[0];
  const patchGenset = (p: Partial<Design['gensets'][number]>) => {
    if (!genset) return;
    upd((d) => ({ ...d, gensets: d.gensets.map((unit) => (unit.id === genset.id ? { ...unit, ...p } : unit)) }));
  };

  const apar = apars.find((unit) => unit.id === activeApar) ?? apars[0];
  const patchApar = (p: Partial<Design['apars'][number]>) => {
    if (!apar) return;
    upd((d) => ({ ...d, apars: (d.apars ?? []).map((unit) => (unit.id === apar.id ? { ...unit, ...p } : unit)) }));
  };

  const exportJson = () => {
    const blob = new Blob([api.exportProject()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'rumah-genset-desain.json';
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  const importJson = (file: File) => {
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

  const isOpen = (key: string) => allOpen || openSection === key;
  const toggle = (key: string) => {
    if (allOpen) {
      setAllOpen(false);
      setOpenSection(key);
      return;
    }
    setOpenSection((current) => (current === key ? '' : key));
  };
  const go = (delta: number) => {
    const index = SECTION_KEYS.indexOf(openSection as (typeof SECTION_KEYS)[number]);
    const next = Math.min(SECTION_KEYS.length - 1, Math.max(0, (index < 0 ? 0 : index) + delta));
    setAllOpen(false);
    setOpenSection(SECTION_KEYS[next]);
  };
  const openIndex = SECTION_KEYS.indexOf(openSection as (typeof SECTION_KEYS)[number]);
  const smallBtn =
    'inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-mist transition hover:border-lime/40 hover:text-lime';

  const sections: SectionMeta[] = [
    {
      id: '01',
      index: '01',
      title: 'Bangunan & atap utama',
      summary: `${design.width} × ${design.depth} cm · tinggi ${design.wallHeight} cm`,
      body: (
        <>
          <NumberField label="Lebar bangunan utama" value={design.width} min={200} max={1200} idPrefix={idPrefix} onChange={(v) => set({ width: v })} />
          <NumberField label="Panjang bangunan" value={design.depth} min={200} max={1500} idPrefix={idPrefix} onChange={(v) => set({ depth: v })} />
          <NumberField label="Tinggi dinding utama" value={design.wallHeight} min={150} max={600} idPrefix={idPrefix} onChange={(v) => set({ wallHeight: v })} />
          <NumberField
            label="Kenaikan atap pelana (rise)"
            value={design.roofRise}
            min={20}
            max={400}
            idPrefix={idPrefix}
            onChange={(v) => set({ roofRise: v })}
            hint={`Puncak atap ±${g.ridgeH} cm · kemiringan ${g.pitchDeg.toFixed(1)}°`}
          />
          <NumberField
            label="Overstek / tritisan"
            value={design.overhang}
            min={0}
            max={200}
            idPrefix={idPrefix}
            onChange={(v) => set({ overhang: v })}
            hint={`Tepi bawah atap (eave) ±${Math.round(g.eaveH)} cm`}
          />
          <Select
            label="Material dinding utama"
            value={design.wallMaterial}
            options={MATERIALS}
            onChange={(v) => set({ wallMaterial: v as WallMaterial })}
          />
        </>
      ),
    },
    {
      id: '02',
      index: '02',
      title: 'Perluasan sisi kiri',
      summary: design.extension.enabled
        ? `Aktif ${design.extension.width} cm · atap datar ${Math.round(g.canopy?.y ?? 0)} cm`
        : 'Nonaktif',
      body: (
        <>
          <ToggleRow
            label="Aktifkan perluasan"
            description="Memasukkan bekas jalur pagar ke dalam bangunan"
            checked={design.extension.enabled}
            onChange={(v) => api.setExtensionEnabled(variant, v)}
          />
          {design.extension.enabled ? (
            <>
              <NumberField label="Lebar perluasan" value={design.extension.width} min={30} max={600} idPrefix={idPrefix} onChange={(v) => api.setExtensionWidth(variant, v)} />
              <NumberField
                label="Tinggi dinding / atap datar"
                value={design.extension.wallHeight}
                min={150}
                max={Math.max(160, Math.round(g.eaveH) - 6)}
                step={5}
                idPrefix={idPrefix}
                onChange={(v) => set({ extension: { ...design.extension, wallHeight: v } })}
                hint={g.canopy ? `Atap datar efektif ${Math.round(g.canopy.y)} cm (maks. ${Math.round(g.eaveH) - 6} cm agar di bawah tritisan).` : undefined}
              />
              <Select
                label="Material dinding perluasan"
                value={design.extension.material}
                options={MATERIALS}
                onChange={(v) => set({ extension: { ...design.extension, material: v as WallMaterial } })}
              />
              {g.canopy?.capped && (
                <p className="mt-1.5 rounded-lg border border-amber/25 bg-amber/[0.07] px-2.5 py-2 text-[11px] leading-snug text-amber">
                  Tinggi dibatasi otomatis ke {Math.round(g.canopy.y)} cm agar atap datar tidak menembus atap pelana.
                </p>
              )}
            </>
          ) : (
            <p className="py-2 text-[11px] leading-snug text-mist-2">
              Nonaktif — lebar bangunan {design.width} cm.
            </p>
          )}
        </>
      ),
    },
    {
      id: '03',
      index: '03',
      title: 'Genset & ruang servis',
      summary: `${design.gensets.length} unit · target jarak ${design.serviceClearance ?? 100} cm`,
      body: (
        <>
          {design.gensets.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1 rounded-lg border border-white/10 bg-black/25 p-1">
              {design.gensets.map((unit, index) => (
                <button
                  key={unit.id}
                  type="button"
                  onClick={() => {
                    setActiveGenset(unit.id);
                    onSelect(unit.id);
                  }}
                  className={cn(
                    'flex-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition',
                    genset?.id === unit.id ? 'bg-lime text-ink' : 'text-mist-2 hover:text-white',
                  )}
                >
                  GS-{String(index + 1).padStart(2, '0')} · {unit.isNew ? 'Baru' : 'Existing'}
                </button>
              ))}
            </div>
          )}

          {genset ? (
            <>
              <div className="mt-2 flex items-center gap-2">
                <input
                  type="color"
                  value={genset.color}
                  onChange={(e) => patchGenset({ color: e.target.value })}
                  className="h-8 w-9 cursor-pointer rounded border border-white/10 bg-transparent"
                  aria-label="Warna genset"
                />
                <input
                  value={genset.label}
                  onChange={(e) => patchGenset({ label: e.target.value })}
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-[12px] font-medium text-white outline-none focus:border-lime/60"
                  aria-label="Nama genset"
                />
                <button
                  type="button"
                  title="Hapus genset"
                  onClick={() => upd((d) => ({ ...d, gensets: d.gensets.filter((unit) => unit.id !== genset.id) }))}
                  className="rounded-lg p-2 text-mist-2 transition hover:bg-white/10 hover:text-rust"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <NumberField label="Lebar unit — arah X" value={genset.w} min={40} max={g.totalWidth} step={5} idPrefix={idPrefix} onChange={(v) => patchGenset({ w: v })} />
              <NumberField label="Panjang unit — arah Z" value={genset.d} min={40} max={g.depth} step={5} idPrefix={idPrefix} onChange={(v) => patchGenset({ d: v })} />
              <NumberField label="Tinggi unit" value={genset.h} min={40} max={400} step={5} idPrefix={idPrefix} onChange={(v) => patchGenset({ h: v })} />
              <NumberField label="Tinggi pondasi beton" value={genset.foundationH} min={0} max={120} step={5} idPrefix={idPrefix} onChange={(v) => patchGenset({ foundationH: v })} />
              <div className="grid grid-cols-2 gap-3">
                <NumberField label="Posisi X (dari kiri)" value={genset.x} min={0} max={Math.max(0, g.totalWidth - genset.w)} step={5} compact idPrefix={idPrefix} onChange={(v) => patchGenset({ x: v })} />
                <NumberField label="Posisi Z (dari blk)" value={genset.z} min={0} max={Math.max(0, g.depth - genset.d)} step={5} compact idPrefix={idPrefix} onChange={(v) => patchGenset({ z: v })} />
              </div>
              {(() => {
                const cl = gensetClearances(design, genset, g);
                return (
                  <div className="my-1.5 grid grid-cols-4 gap-1 rounded-lg border border-white/[0.08] bg-black/25 p-2 text-center">
                    {[
                      ['Kiri', cl.left],
                      ['Kanan', cl.right],
                      ['Blk', cl.back],
                      ['Dpn', cl.front],
                    ].map(([name, val]) => (
                      <div key={String(name)}>
                        <span className="block text-[11.5px] text-mist-2">{name}</span>
                        <span className={cn('font-mono-tech text-[11px]', Number(val) < (design.serviceClearance ?? 100) ? 'text-amber' : 'text-lime')}>
                          {val}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </>
          ) : null}

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() =>
                upd((d) => ({
                  ...d,
                  gensets: [
                    ...d.gensets,
                    {
                      id: 'g' + Date.now(),
                      label: `Genset ${d.gensets.length + 1}`,
                      x: 40,
                      z: 80,
                      w: 120,
                      d: 300,
                      h: 180,
                      foundationH: 30,
                      color: '#f2a65a',
                      isNew: true,
                    },
                  ],
                }))
              }
              className={smallBtn}
            >
              <Plus size={12} /> Tambah genset
            </button>
          </div>
          <NumberField
            label="Target ruang bebas servis"
            value={design.serviceClearance ?? 100}
            min={0}
            max={200}
            step={5}
            idPrefix={idPrefix}
            onChange={(v) => set({ serviceClearance: v })}
            hint="Garis putus zona servis & pemeriksaan jarak mengikuti angka ini. Cocokkan dengan manual pabrikan genset."
          />
        </>
      ),
    },
    {
      id: '04',
      index: '04',
      title: 'APAR & proteksi kebakaran',
      summary: `${apars.length} titik · ${apars.filter((a) => a.media === 'ABC Powder').length} ABC / ${apars.filter((a) => a.media === 'CO2').length} CO2`,
      body: (
        <>
          <p className="mb-2 flex items-start gap-2 rounded-lg border border-rust/20 bg-rust/[0.06] px-2.5 py-2 text-[11px] leading-snug text-[#e5cfc8]">
            <Flame size={13} className="mt-0.5 shrink-0 text-rust" />
            Letakkan APAR di dekat akses keluar, mudah terlihat, tidak menghalangi pintu, dan tidak terlalu dekat dengan sumber panas genset.
          </p>

          {apars.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1 rounded-lg border border-white/10 bg-black/25 p-1">
              {apars.map((unit) => (
                <button
                  key={unit.id}
                  type="button"
                  onClick={() => {
                    setActiveApar(unit.id);
                    onSelect(unit.id);
                  }}
                  className={cn(
                    'flex-1 rounded-md px-2 py-1.5 text-[11px] font-medium transition',
                    apar?.id === unit.id ? 'bg-rust text-ink' : 'text-mist-2 hover:text-white',
                  )}
                >
                  {unit.label}
                </button>
              ))}
            </div>
          )}

          {apar ? (
            <>
              <div className="mt-2 flex items-center gap-2">
                <input
                  value={apar.label}
                  onChange={(e) => patchApar({ label: e.target.value })}
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-[12px] font-medium text-white outline-none focus:border-lime/60"
                  aria-label="Kode / label APAR"
                  placeholder="APAR-01"
                />
                <button
                  type="button"
                  title="Hapus APAR"
                  onClick={() => upd((d) => ({ ...d, apars: (d.apars ?? []).filter((unit) => unit.id !== apar.id) }))}
                  className="rounded-lg p-2 text-mist-2 transition hover:bg-white/10 hover:text-rust"
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <Select
                label="Media pemadam"
                value={apar.media}
                options={APAR_MEDIA}
                onChange={(v) => patchApar({ media: v as AparMedia })}
              />
              <NumberField
                label="Kapasitas tabung"
                value={apar.capacityKg}
                min={1}
                max={25}
                step={1}
                unit="kg"
                idPrefix={idPrefix}
                onChange={(v) => patchApar({ capacityKg: v })}
              />
              <div className="grid grid-cols-2 gap-3">
                <NumberField label="Posisi X (dari kiri)" value={apar.x} min={0} max={g.totalWidth} step={5} compact idPrefix={idPrefix} onChange={(v) => patchApar({ x: v })} />
                <NumberField label="Posisi Z (dari blk)" value={apar.z} min={0} max={g.depth} step={5} compact idPrefix={idPrefix} onChange={(v) => patchApar({ z: v })} />
              </div>
              <NumberField
                label="Tinggi pegangan dari lantai"
                value={apar.mountHeight}
                min={60}
                max={160}
                step={5}
                idPrefix={idPrefix}
                onChange={(v) => patchApar({ mountHeight: v })}
                hint={`Acuan ergonomis 90–125 cm · jarak lurus ke pusat pintu ±${aparDoorDistance(design, apar, g)} cm.`}
              />
            </>
          ) : (
            <p className="py-2 text-[11.5px] text-mist-2">Belum ada APAR pada skenario ini.</p>
          )}

          <button
            type="button"
            onClick={() =>
              upd((d) => ({
                ...d,
                apars: [
                  ...(d.apars ?? []),
                  {
                    id: 'apar-' + Date.now(),
                    label: `APAR-${String((d.apars ?? []).length + 1).padStart(2, '0')}`,
                    media: 'ABC Powder',
                    capacityKg: 6,
                    x: Math.round(g.totalWidth / 2),
                    z: Math.max(30, g.depth - 60),
                    mountHeight: 120,
                    isNew: true,
                  },
                ],
              }))
            }
            className={cn(smallBtn, 'mt-2')}
          >
            <Plus size={12} /> Tambah titik APAR
          </button>
        </>
      ),
    },
    {
      id: '05',
      index: '05',
      title: 'Tiang struktur',
      summary: `${design.columns.length} titik${design.columns.some((c) => c.isNew) ? ' · ada tiang baru' : ''}`,
      body: (
        <div className="space-y-1">
          <div className="grid grid-cols-[1fr_54px_54px_48px_24px] items-center gap-1 font-mono-tech text-[11px] uppercase tracking-[0.05em] text-mist-2">
            <span>Label</span>
            <span>X</span>
            <span>Z</span>
            <span>Ukr</span>
            <span />
          </div>
          {design.columns.map((column) => (
            <div
              key={column.id}
              onClick={() => onSelect(column.id)}
              className={cn(
                'grid grid-cols-[1fr_54px_54px_48px_24px] items-center gap-1 rounded-lg px-1 py-1 transition',
                selectedId === column.id ? 'bg-lime/[0.08] ring-1 ring-lime/30' : 'hover:bg-white/[0.03]',
              )}
            >
              <input
                value={column.label}
                onChange={(e) =>
                  upd((d) => ({
                    ...d,
                    columns: d.columns.map((c) => (c.id === column.id ? { ...c, label: e.target.value } : c)),
                  }))
                }
                aria-label={`Label ${column.label}`}
                className={cn(
                  'min-w-0 rounded border border-white/10 bg-black/30 px-1.5 py-1.5 text-[11px] outline-none focus:border-lime/60',
                  column.isNew ? 'font-semibold text-amber' : 'text-[#dfe7dd]',
                )}
              />
              <input
                type="number"
                step={5}
                value={column.x}
                aria-label={`X ${column.label}`}
                onChange={(e) =>
                  upd((d) => ({
                    ...d,
                    columns: d.columns.map((c) => (c.id === column.id ? { ...c, x: Number(e.target.value) } : c)),
                  }))
                }
                className={ICON_INPUT}
              />
              <input
                type="number"
                step={5}
                value={column.z}
                aria-label={`Z ${column.label}`}
                onChange={(e) =>
                  upd((d) => ({
                    ...d,
                    columns: d.columns.map((c) => (c.id === column.id ? { ...c, z: Number(e.target.value) } : c)),
                  }))
                }
                className={ICON_INPUT}
              />
              <input
                type="number"
                step={5}
                value={column.size}
                aria-label={`Ukuran ${column.label}`}
                onChange={(e) =>
                  upd((d) => ({
                    ...d,
                    columns: d.columns.map((c) => (c.id === column.id ? { ...c, size: Math.max(10, Number(e.target.value)) } : c)),
                  }))
                }
                className={ICON_INPUT}
              />
              <button
                type="button"
                title="Hapus tiang"
                onClick={() => upd((d) => ({ ...d, columns: d.columns.filter((c) => c.id !== column.id) }))}
                className="text-mist-2 transition hover:text-rust"
              >
                <Minus size={13} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={() =>
              upd((d) => ({
                ...d,
                columns: [
                  ...d.columns,
                  {
                    id: 'k' + Date.now(),
                    label: `K${d.columns.length + 1}`,
                    x: Math.round(g.totalWidth / 2),
                    z: Math.round(g.depth / 2),
                    size: 30,
                    isNew: true,
                  },
                ],
              }))
            }
            className={cn(smallBtn, 'mt-2')}
          >
            <Plus size={12} /> Tambah tiang
          </button>
          <p className="pt-1 text-[11px] leading-snug text-mist-2">
            X/Z = titik as tiang dari sudut kiri-belakang. Bisa juga digeser langsung di denah.
          </p>
        </div>
      ),
    },
    {
      id: '06',
      index: '06',
      title: 'Pintu & pagar',
      summary: `Pintu ${design.door.width}×${design.door.height} cm · pagar ${design.fence.visible ? `${design.fence.gap} cm` : 'nonaktif'}`,
      body: (
        <>
          <Select
            label="Posisi dinding pintu"
            value={design.door.wall}
            options={WALLS}
            onChange={(v) => set({ door: { ...design.door, wall: v as WallSide } })}
          />
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="Lebar pintu" value={design.door.width} min={50} max={400} compact idPrefix={idPrefix} onChange={(v) => set({ door: { ...design.door, width: v } })} />
            <NumberField label="Tinggi pintu" value={design.door.height} min={120} max={400} compact idPrefix={idPrefix} onChange={(v) => set({ door: { ...design.door, height: v } })} />
          </div>
          <NumberField
            label="Jarak pintu dari awal dinding"
            value={design.door.offset}
            min={0}
            max={Math.max(0, (design.door.wall === 'front' || design.door.wall === 'back' ? g.totalWidth : g.depth) - design.door.width)}
            idPrefix={idPrefix}
            onChange={(v) => set({ door: { ...design.door, offset: v } })}
            hint="Dari tepi kiri (dinding depan/belakang) atau tepi belakang (dinding samping)."
          />
          <div className="mt-2 border-t border-white/[0.08] pt-1">
            <ToggleRow
              label="Tampilkan pagar sisi kiri"
              description="Konteks batas lahan pada denah & model"
              checked={design.fence.visible}
              onChange={(v) => set({ fence: { ...design.fence, visible: v } })}
            />
            {design.fence.visible && (
              <div className="grid grid-cols-2 gap-3">
                <NumberField label="Jarak ke dinding" value={design.fence.gap} min={0} max={600} compact idPrefix={idPrefix} onChange={(v) => set({ fence: { ...design.fence, gap: v } })} />
                <NumberField label="Tinggi pagar" value={design.fence.height} min={50} max={400} compact idPrefix={idPrefix} onChange={(v) => set({ fence: { ...design.fence, height: v } })} />
              </div>
            )}
          </div>
        </>
      ),
    },
    {
      id: '07',
      index: '07',
      title: 'Catatan & cadangan data',
      summary: `${design.notes.length} catatan · ${api.versions.length} versi tersimpan`,
      body: (
        <>
          <textarea
            value={design.notes.join('\n')}
            onChange={(e) => set({ notes: e.target.value.split('\n') })}
            rows={5}
            aria-label="Catatan desain"
            className="mt-1 w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-2 text-[12px] leading-relaxed text-[#dfe7dd] outline-none transition focus:border-lime/60 focus:ring-1 focus:ring-lime/20"
          />
          <p className="mt-1 text-[11px] text-mist-2">Satu baris = satu poin catatan; ikut tercetak pada lembar pemeriksaan PDF.</p>

          <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/[0.08] pt-3">
            <button type="button" onClick={exportJson} className={smallBtn + ' justify-center'}>
              <Download size={12} /> Ekspor JSON
            </button>
            <button type="button" onClick={() => fileRef.current?.click()} className={smallBtn + ' justify-center'}>
              <Upload size={12} /> Impor JSON
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])}
            />
          </div>
          <button
            type="button"
            onClick={() => {
              if (confirm('Kembalikan BEFORE & AFTER ke data survey awal? Perubahan yang belum disimpan sebagai versi akan hilang.'))
                api.reset();
            }}
            className="mt-2 w-full rounded-lg border border-white/10 px-2.5 py-2 text-[11px] text-mist-2 transition hover:border-rust/40 hover:text-rust"
          >
            Reset semua skenario
          </button>
        </>
      ),
    },
  ];

  const isDock = surface === 'dock';

  return (
    <div
      className={cn(
        'flex flex-col overflow-hidden border border-white/10 bg-[#0e1618]/95',
        isDock
          ? 'h-full max-h-full rounded-xl shadow-[0_30px_80px_-30px_rgba(0,0,0,1)] backdrop-blur-xl'
          : 'max-h-[78vh] rounded-2xl xl:max-h-[calc(100vh-6.5rem)]',
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-white/[0.08] bg-[#0e1618]/95 px-4 py-3 backdrop-blur">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-lime/25 bg-lime/10 text-lime">
            <PencilRuler size={15} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold text-[#e5ece1]">Edit ukuran & posisi</p>
            <p className="truncate font-mono-tech text-[11px] uppercase tracking-[0.08em] text-mist-2">
              {variant} · autosave aktif
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <ResetButton
            onClick={() => {
              if (confirm(`Kembalikan desain ${variant.toUpperCase()} ke data survey awal?`)) api.reset(variant);
            }}
            label="Reset"
          />
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Sembunyikan panel editor"
              className="rounded-full p-1.5 text-mist-2 transition hover:bg-white/10 hover:text-white"
            >
              <X size={14} />
            </button>
          ) : null}
        </div>
      </div>

      <div className="shrink-0 border-b border-white/[0.07] px-4 py-2.5">
        <div className="flex gap-1 overflow-x-auto no-scrollbar">
          {sections.map((section) => (
            <button
              key={section.id}
              type="button"
              title={section.title}
              onClick={() => {
                setAllOpen(false);
                setOpenSection(section.id);
              }}
              className={cn(
                'shrink-0 rounded-lg border px-2.5 py-1.5 font-mono-tech text-[10.5px] transition',
                !allOpen && openSection === section.id
                  ? 'border-lime/40 bg-lime/15 text-lime'
                  : 'border-white/10 bg-white/[0.02] text-mist-2 hover:border-white/25 hover:text-white',
              )}
            >
              {section.index}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setAllOpen((value) => !value)}
            title={allOpen ? 'Tampilkan satu bagian saja' : 'Buka semua bagian'}
            className={cn(
              'ml-auto shrink-0 rounded-lg border px-2 py-1.5 font-mono-tech text-[11.5px] transition',
              allOpen ? 'border-lime/30 bg-lime/10 text-lime' : 'border-white/10 text-mist-2 hover:text-white',
            )}
          >
            {allOpen ? 'Fokus' : 'Semua'}
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {sections.map((section, index) => (
          <SectionShell
            key={section.id}
            index={section.index}
            title={section.title}
            summary={section.summary}
            open={isOpen(section.id)}
            onToggle={() => toggle(section.id)}
            isLast={index === sections.length - 1}
          >
            {section.body}
          </SectionShell>
        ))}
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-white/[0.08] bg-[#0a1214] px-4 py-2.5">
        <button
          type="button"
          onClick={() => go(-1)}
          disabled={allOpen || openIndex <= 0}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-mist transition hover:border-lime/40 hover:text-lime disabled:opacity-35 disabled:hover:border-white/10 disabled:hover:text-mist"
        >
          <ChevronLeft size={12} /> Sebelumnya
        </button>
        <span className="font-mono-tech text-[11.5px] text-mist-2">
          {allOpen ? '7 bagian' : `${openSection || '01'} / 07`}
        </span>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={allOpen || openIndex >= SECTION_KEYS.length - 1}
          className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-1.5 text-[11px] text-mist transition hover:border-lime/40 hover:text-lime disabled:opacity-35 disabled:hover:border-white/10 disabled:hover:text-mist"
        >
          Berikutnya <ChevronRight size={12} />
        </button>
      </div>
    </div>
  );
}
