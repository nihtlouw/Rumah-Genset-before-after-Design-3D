import { Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { Vector3 } from 'three';
import { Compass, Eye, Layers3, Maximize2, Minimize2, RotateCw, Ruler, SlidersHorizontal, Tag, X } from 'lucide-react';
import type { Design, POV, Variant, ViewOptions } from '../../types';
import { derive } from '../../lib/geometry';
import { cn } from '../../utils/cn';
import { Building, Context } from './Building';
import { HelpPopover } from '../ui';

export interface PovRequest {
  pov: POV;
  n: number;
}

export const POV_LIST: { id: POV; label: string; short: string; hint: string }[] = [
  { id: 'iso', label: 'Isometrik', short: 'ISO', hint: 'Tampak 3D dari depan–kanan–atas' },
  { id: 'front', label: 'Depan', short: 'DEPAN', hint: 'Sisi pintu masuk' },
  { id: 'back', label: 'Belakang', short: 'BELAKANG', hint: 'Sisi belakang bangunan' },
  { id: 'left', label: 'Kiri', short: 'KIRI', hint: 'Sisi perluasan / bekas jalur pagar' },
  { id: 'right', label: 'Kanan', short: 'KANAN', hint: 'Sisi kanan bangunan' },
  { id: 'top', label: 'Atas', short: 'ATAS', hint: 'Dilihat dari atas (atap)' },
  { id: 'isoBack', label: 'Iso belakang', short: 'ISO-B', hint: 'Tampak 3D dari belakang–kiri–atas' },
  { id: 'interior', label: 'Interior', short: 'INTERIOR', hint: 'Berdiri di dalam ruang, dekat pintu' },
];

const TARGET_Y = (design: Design) => (design.wallHeight / 100) * 0.36;

function computePose(pov: POV, design: Design, aspect = 1.6): { position: Vector3; target: Vector3 } {
  const g = derive(design);
  const W = g.totalWidth / 100;
  const D = g.depth / 100;
  const Hh = g.ridgeH / 100;
  const dist = (Math.max(W, D, Hh) * 0.98 + 2.9) * (aspect < 1.05 ? 1.34 : 1);
  const height = Math.max(g.ridgeH, 380) / 100;
  const target = new Vector3(0, Math.min(1.7, TARGET_Y(design)), 0);
  const ox = g.totalWidth / 2;
  const oz = g.depth / 2;
  const X = (x: number) => (x - ox) / 100;
  const Z = (z: number) => (z - oz) / 100;

  switch (pov) {
    case 'iso':
      return { position: new Vector3(dist * 0.74, height * 1.42, dist * 0.92), target };
    case 'isoBack':
      return { position: new Vector3(-dist * 0.74, height * 1.42, -dist * 0.92), target };
    case 'front':
      return { position: new Vector3(0.01, height * 0.62, dist * 1.18), target };
    case 'back':
      return { position: new Vector3(-0.01, height * 0.62, -dist * 1.18), target };
    case 'left':
      return { position: new Vector3(-dist * 1.18, height * 0.6, 0.01), target };
    case 'right':
      return { position: new Vector3(dist * 1.18, height * 0.6, -0.01), target };
    case 'top':
      return { position: new Vector3(0.02, dist * 1.4, 0.9), target: new Vector3(0, 0.2, 0) };
    case 'interior': {
      const dr = design.door;
      let pos: Vector3;
      if (dr.wall === 'front') pos = new Vector3(X(dr.offset + dr.width / 2), 1.62, Z(design.depth) - 0.62);
      else if (dr.wall === 'back') pos = new Vector3(X(dr.offset + dr.width / 2), 1.62, Z(0) + 0.62);
      else if (dr.wall === 'left') pos = new Vector3(X(0) + 0.62, 1.62, Z(dr.offset + dr.width / 2));
      else pos = new Vector3(X(g.totalWidth) - 0.62, 1.62, Z(dr.offset + dr.width / 2));
      const dir = new Vector3(0, 1.32, 0).sub(pos).normalize();
      return { position: pos, target: pos.clone().add(dir.multiplyScalar(2.4)) };
    }
    default:
      return { position: new Vector3(dist * 0.74, height * 1.42, dist * 0.92), target };
  }
}

function CameraRig({ request, design, autoRotate }: { request: PovRequest; design: Design; autoRotate: boolean }) {
  const controls = useRef<OrbitControlsImpl>(null);
  const goal = useRef<{ position: Vector3; target: Vector3 } | null>(null);
  const { camera, size } = useThree();
  const lastN = useRef(-1);
  const aspect = size.width / Math.max(size.height, 1);

  const pose = useMemo(() => computePose(request.pov, design, aspect), [request.pov, design, aspect]);

  useEffect(() => {
    if (request.n !== lastN.current) {
      lastN.current = request.n;
      goal.current = pose;
    }
  }, [pose, request.n]);

  useEffect(() => {
    camera.position.copy(pose.position);
    if (controls.current) {
      controls.current.target.copy(pose.target);
      controls.current.update();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame((_, dt) => {
    const next = goal.current;
    const ctl = controls.current;
    if (!next || !ctl) return;
    const k = 1 - Math.pow(0.0018, Math.min(dt, 0.08));
    camera.position.lerp(next.position, k);
    ctl.target.lerp(next.target, k);
    ctl.update();
    if (camera.position.distanceTo(next.position) < 0.02 && ctl.target.distanceTo(next.target) < 0.02) {
      camera.position.copy(next.position);
      ctl.target.copy(next.target);
      goal.current = null;
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping
      dampingFactor={0.075}
      minDistance={0.6}
      maxDistance={42}
      minPolarAngle={0.06}
      maxPolarAngle={Math.PI / 2.04}
      autoRotate={autoRotate}
      autoRotateSpeed={0.62}
      target={[0, Math.min(1.7, TARGET_Y(design)), 0]}
      onStart={() => {
        goal.current = null;
      }}
    />
  );
}

/** Kompas di overlay HTML; jarum mengikuti azimuth kamera. */
function CompassSync({ needleRef }: { needleRef: React.RefObject<HTMLDivElement | null> }) {
  useFrame(({ camera }) => {
    if (!needleRef.current) return;
    const azimuth = Math.atan2(camera.position.x, camera.position.z);
    needleRef.current.style.transform = `rotate(${azimuth}rad)`;
  });
  return null;
}

function StudioLights() {
  return (
    <>
      <hemisphereLight args={['#d9f0f4', '#141c1a', 0.82]} />
      <ambientLight intensity={0.32} />
      <directionalLight
        position={[8.5, 12.5, 7.5]}
        intensity={2.35}
        color="#fff4dd"
        castShadow
        shadow-mapSize-width={2048}
        shadow-mapSize-height={2048}
        shadow-camera-left={-14}
        shadow-camera-right={14}
        shadow-camera-top={14}
        shadow-camera-bottom={-14}
        shadow-camera-near={0.5}
        shadow-camera-far={48}
        shadow-bias={-0.0004}
      />
      <directionalLight position={[-9, 6.5, -7]} intensity={0.85} color="#9ed9e4" />
      <directionalLight position={[0, 4, 11]} intensity={0.34} color="#e8f0db" />
      <spotLight position={[-6.5, 9, 8.5]} angle={0.8} penumbra={1} intensity={12} color="#e8f2da" distance={26} />
    </>
  );
}

export interface ViewerSelection {
  title: string;
  meta: string;
  dims?: { label: string; value: string }[];
}

export function Viewer3D({
  design,
  options,
  request,
  mode,
  onPov,
  onToggle,
  onReset,
  selectedId,
  onSelect,
  selection,
  editorSlot,
  present = false,
  className = '',
  extraToolbar,
}: {
  design: Design;
  options: ViewOptions;
  request: PovRequest;
  mode: Variant;
  onPov?: (pov: POV) => void;
  onToggle?: (key: keyof ViewOptions) => void;
  onReset?: () => void;
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  selection?: ViewerSelection | null;
  /** panel editor yang bisa mengambang saat layar penuh */
  editorSlot?: ReactNode;
  /** mode presentasi: sembunyikan kontrol sekunder & perbesar kanvas */
  present?: boolean;
  className?: string;
  extraToolbar?: ReactNode;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const needleRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(false);
  const [ready, setReady] = useState(false);
  const [editorOpen, setEditorOpen] = useState(true);

  useEffect(() => {
    const onChange = () => {
      const isFull = !!document.fullscreenElement;
      setFull(isFull);
      if (isFull && editorSlot && !present) setEditorOpen(true);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [editorSlot, present]);

  /* pintasan E untuk menyembunyikan / memunculkan editor saat layar penuh */
  useEffect(() => {
    if (!full || !editorSlot) return;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key.toLowerCase() === 'e') {
        event.preventDefault();
        setEditorOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full, editorSlot]);

  const toggleFull = () => {
    if (document.fullscreenElement) void document.exitFullscreen?.();
    else void wrapRef.current?.requestFullscreen?.();
  };

  const activePov = POV_LIST.find((item) => item.id === request.pov) ?? POV_LIST[0];
  const g = derive(design);

  const toggles: { key: keyof ViewOptions; label: string; icon: ReactNode }[] = [
    { key: 'showDimensions', label: 'Ukuran', icon: <Ruler size={12} /> },
    { key: 'showLabels', label: 'Label', icon: <Tag size={12} /> },
    { key: 'showRoof', label: options.showRoof ? 'Atap tertutup' : 'Atap dibuka', icon: <Layers3 size={12} /> },
    { key: 'transparentWalls', label: 'Transparan', icon: <Eye size={12} /> },
    { key: 'showContext', label: 'Konteks', icon: <Layers3 size={12} /> },
  ];

  const topBtn =
    'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] border border-white/10 bg-control px-2.5 text-[11.5px] text-mist transition hover:border-white/20 hover:text-white';
  const topBtnActive = 'border-white/25 bg-white/[0.1] text-white';

  return (
    <div
      ref={wrapRef}
      className={cn(
        'surface-card relative overflow-hidden',
        full && 'flex h-screen w-screen flex-col rounded-none border-0 bg-ink',
        className,
      )}
    >
      {/* ---------------- SATU BAR ATAS: judul · POV · aksi ---------------- */}
      <div className="flex flex-wrap items-center gap-2 border-b border-white/[0.07] px-3.5 py-2.5">
        <div className="flex shrink-0 items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-[10px] border border-white/10 bg-control text-mist">
            <Compass size={13} />
          </span>
          <p className="text-[12.5px] font-medium text-[#e8efe4]">
            {mode === 'before' ? 'Before · Eksisting' : 'After · Usulan'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Sudut pandang 3D"
          className="no-scrollbar order-3 flex w-full items-center gap-0.5 overflow-x-auto rounded-[10px] border border-white/[0.08] bg-control p-1 lg:order-none lg:mx-1 lg:w-auto lg:flex-1"
        >
          {POV_LIST.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={request.pov === item.id}
              title={item.hint}
              onClick={() => onPov?.(item.id)}
              className={cn(
                'shrink-0 rounded-[10px] px-2.5 py-1 text-[11.5px] capitalize transition',
                request.pov === item.id ? 'bg-white/[0.12] text-white' : 'text-mist-2 hover:text-white',
              )}
            >
              {item.short.toLowerCase()}
            </button>
          ))}
        </div>

        <div className="ml-auto flex items-center gap-1">
          {!present && (
            <button type="button" onClick={() => onPov?.('iso')} className={topBtn} title="Kembali ke tampilan isometrik">
              <Compass size={12} />
              <span className="hidden sm:inline">Reset</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggle?.('autoRotate')}
            aria-pressed={options.autoRotate}
            className={cn(topBtn, options.autoRotate && topBtnActive)}
            title="Putar model otomatis"
          >
            <RotateCw size={12} className={options.autoRotate ? 'animate-spin' : ''} />
            <span className="hidden sm:inline">Putar</span>
          </button>
          {full && editorSlot ? (
            <button
              type="button"
              onClick={() => setEditorOpen((value) => !value)}
              aria-pressed={editorOpen}
              title="Tampilkan / sembunyikan editor (E)"
              className={cn(topBtn, editorOpen && topBtnActive)}
            >
              <SlidersHorizontal size={12} /> Editor
            </button>
          ) : null}
          <button
            type="button"
            onClick={toggleFull}
            title={full ? 'Keluar dari layar penuh' : 'Layar penuh'}
            className={topBtn}
          >
            {full ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
            <span className="hidden sm:inline">{full ? 'Keluar' : 'Layar penuh'}</span>
          </button>
        </div>
      </div>

      {/* ---------------- KANVAS ---------------- */}
      <div
        className={cn(
          'relative w-full bg-[radial-gradient(ellipse_at_55%_18%,#1b2b2b_0%,#0d1618_46%,#080e10_100%)]',
          full
            ? 'min-h-0 flex-1'
            : present
              ? 'h-[420px] sm:h-[520px] xl:h-[600px]'
              : 'h-[380px] sm:h-[470px] xl:h-[540px]',
        )}
      >
        <Canvas
          shadows
          dpr={[1, 1.8]}
          gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
          camera={{ position: [9, 7, 10], fov: 38, near: 0.1, far: 140 }}
          onCreated={() => setReady(true)}
          onPointerMissed={() => onSelect?.(null)}
        >
          <Suspense fallback={null}>
            <StudioLights />
            <CameraRig request={request} design={design} autoRotate={options.autoRotate} />
            <CompassSync needleRef={needleRef} />
            <Context design={design} show={options.showContext} />
            <Building design={design} options={present ? { ...options, showLabels: false } : options} selectedId={selectedId ?? null} onSelect={onSelect} />
          </Suspense>
        </Canvas>

        {!ready && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface-2">
            <div className="flex items-center gap-2.5 text-[12px] text-mist">
              <span className="h-3 w-3 animate-spin rounded-full border border-white/25 border-t-white" />
              Menyiapkan model 3D…
            </div>
          </div>
        )}

        {/* satu penanda POV di kiri atas */}
        <div className="pointer-events-none absolute left-3 top-3">
          <span className="rounded-[10px] border border-white/10 bg-ink/60 px-2.5 py-1 text-[11px] text-mist backdrop-blur">
            {activePov.label}
          </span>
        </div>

        {/* kompas */}
        <div className="pointer-events-none absolute right-3 top-3">
          <div className="relative flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-ink/55 backdrop-blur">
            <div ref={needleRef} className="absolute inset-0">
              <svg viewBox="0 0 44 44" className="h-full w-full">
                <path d="M22 6 L26 22 L22 19 L18 22 Z" fill="#c6f75c" />
                <path d="M22 38 L18 22 L22 25 L26 22 Z" fill="#93a3a3" opacity="0.5" />
              </svg>
            </div>
            <span className="absolute -top-1 font-mono-tech text-[8px] text-mist">N</span>
          </div>
        </div>

        {/* satu penanda ukuran di kiri bawah */}
        <div className="pointer-events-none absolute bottom-3 left-3">
          <span className="rounded-[10px] border border-white/10 bg-ink/60 px-2.5 py-1 font-mono-tech text-[11px] text-mist backdrop-blur">
            {g.totalWidth} × {g.depth} cm · puncak {g.ridgeH}
          </span>
        </div>

        {/* ---------------- PANEL EDITOR MENGAMBANG (layar penuh) ---------------- */}
        {full && editorSlot ? (
          <>
            <div
              className={cn(
                'absolute bottom-3 right-3 top-3 z-30 w-[336px] max-w-[calc(100%-1.5rem)] transition-all duration-200',
                editorOpen ? 'translate-x-0 opacity-100' : 'pointer-events-none translate-x-[calc(100%+1rem)] opacity-0',
              )}
            >
              {editorSlot}
            </div>
            {!editorOpen ? (
              <button
                type="button"
                onClick={() => setEditorOpen(true)}
                className="absolute right-3 top-3 z-30 inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-white/15 bg-[#0e1618]/95 px-3 text-[12px] font-medium text-[#e8efe4] shadow-xl backdrop-blur transition hover:bg-white/10"
              >
                <SlidersHorizontal size={12} /> Edit ukuran
              </button>
            ) : null}
          </>
        ) : null}

        {/* kartu elemen terpilih */}
        {selection && (
          <div
            className={cn(
              'absolute bottom-3 z-20 w-[248px] max-w-[calc(100%-24px)] rounded-[16px] border border-white/10 bg-[#0e1618]/95 p-3.5 shadow-2xl backdrop-blur-md',
              full && editorOpen && editorSlot ? 'left-3' : 'right-3',
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-mist-2">Elemen terpilih</p>
                <p className="mt-0.5 truncate text-[12.5px] font-medium leading-tight text-[#eaf0e5]">{selection.title}</p>
                <p className="mt-0.5 font-mono-tech text-[11px] leading-relaxed text-mist-2">{selection.meta}</p>
              </div>
              <button
                type="button"
                aria-label="Tutup detail"
                onClick={() => onSelect?.(null)}
                className="rounded-[10px] p-1 text-mist-2 transition hover:bg-white/10 hover:text-white"
              >
                <X size={12} />
              </button>
            </div>
            {selection.dims?.length ? (
              <div className="mt-2 space-y-1 border-t border-white/[0.08] pt-2">
                {selection.dims.slice(0, 3).map((dim) => (
                  <div key={dim.label} className="flex items-baseline justify-between gap-2">
                    <span className="text-[11.5px] text-mist-2">{dim.label}</span>
                    <span className="font-mono-tech text-[11.5px] text-[#dce6d8]">{dim.value}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        )}
      </div>

      {/* ---------------- BAR TAMPILAN (disembunyikan saat Presentasi) ---------------- */}
      {(!present || extraToolbar) && (
        <div className="flex flex-wrap items-center gap-1 border-t border-white/[0.07] px-3 py-2">
          {!present &&
            toggles.map((toggle) => (
              <button
                key={toggle.key}
                type="button"
                aria-pressed={options[toggle.key]}
                onClick={() => onToggle?.(toggle.key)}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-[10px] border px-2.5 text-[11.5px] transition',
                  options[toggle.key]
                    ? 'border-white/20 bg-white/[0.07] text-[#e8efe4]'
                    : 'border-transparent text-mist-2 hover:border-white/10 hover:text-white',
                )}
              >
                {toggle.icon}
                {toggle.label}
              </button>
            ))}
          {!present && onReset && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex h-8 items-center rounded-[10px] px-2.5 text-[11.5px] text-mist-2 transition hover:bg-white/[0.05] hover:text-white"
            >
              ↺ Tampilan awal
            </button>
          )}
          <div className="ml-auto flex items-center">
            <HelpPopover
              title="Navigasi model 3D"
              items={[
                'Tarik untuk memutar sudut pandang; scroll atau cubit untuk zoom.',
                'Klik elemen bangunan untuk melihat dimensi utamanya.',
                'Gunakan Layar penuh lalu tekan E untuk membuka atau menutup editor.',
              ]}
            />
          </div>
          {extraToolbar ? <div className="w-full">{extraToolbar}</div> : null}
        </div>
      )}
    </div>
  );
}
