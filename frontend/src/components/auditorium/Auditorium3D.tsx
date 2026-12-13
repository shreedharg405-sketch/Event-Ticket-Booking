import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { motion } from 'framer-motion';
import { Loader2, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import * as THREE from 'three';
import type { EventItem, EventSeatItem } from '../../types';
import { AuditoriumHall3D } from './AuditoriumHall3D';
import {
  CameraControls3D,
  type CameraControlsHandle
} from './CameraControls3D';
import { SeatingSection3D } from './SeatingSection3D';
import { Stage3D } from './Stage3D';
import type {
  AuditoriumLayout,
  CameraPreset,
  SeatTier,
  SectionFocusId
} from './seatLayout3D';

export function detectWebGLSupport(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') ||
          canvas.getContext('webgl') ||
          canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

interface Auditorium3DProps {
  event: EventItem;
  layout: AuditoriumLayout;
  selectedIds: number[];
  focusedSeatId: number | null;
  activePresetId: SectionFocusId;
  reducedMotion: boolean;
  onSelectPreset: (id: SectionFocusId) => void;
  onToggleSeat: (seat: EventSeatItem) => void;
  onWebGLUnavailable?: () => void;
}

export const Auditorium3D: React.FC<Auditorium3DProps> = ({
  event,
  layout,
  selectedIds,
  focusedSeatId,
  activePresetId,
  reducedMotion,
  onSelectPreset,
  onToggleSeat,
  onWebGLUnavailable
}) => {
  const cameraControlsRef = useRef<CameraControlsHandle>(null);
  const [transitionNonce, setTransitionNonce] = useState(0);
  const [sceneReady, setSceneReady] = useState(false);
  const [webglSupported] = useState(() => detectWebGLSupport());

  useEffect(() => {
    if (!webglSupported) {
      onWebGLUnavailable?.();
    }
  }, [webglSupported, onWebGLUnavailable]);

  const activePreset: CameraPreset =
    layout.cameraPresets.find((p) => p.id === activePresetId) ||
    layout.cameraPresets[0];

  const primaryCameraPresets = layout.cameraPresets.filter((p) =>
    ['overview', 'front', 'rear', 'left', 'right', 'top'].includes(p.id)
  );

  const activeTierFilter: SeatTier | 'ALL' =
    activePresetId === 'vip'
      ? 'VIP'
      : activePresetId === 'gold'
      ? 'Gold'
      : activePresetId === 'standard'
      ? 'Standard'
      : 'ALL';

  const handleResetCamera = () => {
    onSelectPreset('overview');
    setTransitionNonce((n) => n + 1);
    cameraControlsRef.current?.resetView();
  };

  if (!webglSupported) {
    return (
      <div className="flex h-[400px] items-center justify-center rounded-2xl border border-[#E2E5E9] bg-[#F5F2EA] text-center text-sm font-medium text-[#273449]">
        3D WebGL context unavailable on this device. Switching to 2D Seat Map...
      </div>
    );
  }

  return (
    <motion.div
      initial={reducedMotion ? false : { opacity: 0, scale: 0.985 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: reducedMotion ? 0 : 0.42, ease: 'easeOut' }}
      className="relative h-[400px] w-full overflow-hidden rounded-2xl border border-[#E2E5E9] bg-[#F5F2EA] shadow-inner sm:h-[455px] lg:h-[490px]"
      aria-label="Interactive 3D concert hall seating"
    >
      {!sceneReady && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2 bg-[#F5F2EA]/95 text-[#273449]">
          <Loader2 className="h-7 w-7 animate-spin text-[#B88A46]" />
          <p className="text-xs font-semibold tracking-wider text-[#273449]">
            Preparing Luxury Symphony Concert Hall...
          </p>
        </div>
      )}

      {/* Top-Right Zoom & Reset View Controls */}
      <div className="absolute right-3 top-3 z-10 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => cameraControlsRef.current?.zoomIn()}
          aria-label="Zoom in auditorium"
          title="Zoom in"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E5E9] bg-white/95 text-[#273449] shadow-sm backdrop-blur-md transition hover:border-[#B88A46] hover:text-[#B88A46]"
        >
          <ZoomIn className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => cameraControlsRef.current?.zoomOut()}
          aria-label="Zoom out auditorium"
          title="Zoom out"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E5E9] bg-white/95 text-[#273449] shadow-sm backdrop-blur-md transition hover:border-[#B88A46] hover:text-[#B88A46]"
        >
          <ZoomOut className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={handleResetCamera}
          aria-label="Reset camera view"
          title="Reset View"
          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E5E9] bg-white/95 px-2.5 text-xs font-semibold text-[#273449] shadow-sm backdrop-blur-md transition hover:border-[#D4AF37] hover:bg-[#7B1E2B] hover:text-white"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Reset View</span>
        </button>
      </div>

      {/* Bottom 360° Camera View Presets */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center justify-center gap-1.5">
        {primaryCameraPresets.map((preset) => {
          const active = preset.id === activePresetId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => {
                onSelectPreset(preset.id);
                setTransitionNonce((n) => n + 1);
              }}
              className={`pointer-events-auto rounded-full border px-3 py-1 text-[11px] font-semibold shadow-sm backdrop-blur-md transition ${
                active
                  ? 'border-[#D4AF37] bg-[#7B1E2B] text-white shadow-md'
                  : 'border-[#E2E5E9] bg-white/95 text-[#273449] hover:border-[#7B1E2B]/50 hover:text-[#7B1E2B]'
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      <Canvas
        shadows="soft"
        dpr={[1, 1.75]}
        gl={{
          antialias: true,
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05
        }}
        camera={{
          position: activePreset.position,
          fov: 60,
          near: 0.1,
          far: 140
        }}
        onCreated={() => setSceneReady(true)}
      >
        <color attach="background" args={['#F5F2EA']} />
        <fog attach="fog" args={['#F5F2EA', 38, 82]} />

        <ambientLight intensity={0.88} color="#FFFDF7" />
        <hemisphereLight args={['#FFFDF7', '#C9BFA9', 0.85]} />
        <directionalLight
          position={[8, 16, 12]}
          intensity={1.15}
          color="#FFF8EB"
          castShadow
          shadow-bias={-0.0004}
          shadow-mapSize-width={1024}
          shadow-mapSize-height={1024}
          shadow-camera-near={1}
          shadow-camera-far={55}
          shadow-camera-left={-22}
          shadow-camera-right={22}
          shadow-camera-top={22}
          shadow-camera-bottom={-22}
        />
        <directionalLight position={[-10, 11, 8]} intensity={0.5} color="#F0F5FF" />
        <pointLight position={[-9, 6.5, 1]} intensity={0.4} color="#FFE9C2" distance={26} />
        <pointLight position={[9, 6.5, 1]} intensity={0.4} color="#FFE9C2" distance={26} />

        <Suspense fallback={null}>
          <AuditoriumHall3D layout={layout} />
          <Stage3D
            hall={layout.hall}
            eventName={event.name}
            reducedMotion={reducedMotion}
          />
          <SeatingSection3D
            layout={layout}
            selectedIds={selectedIds}
            focusedSeatId={focusedSeatId}
            activeTierFilter={activeTierFilter}
            reducedMotion={reducedMotion}
            onToggleSeat={onToggleSeat}
          />
          <CameraControls3D
            ref={cameraControlsRef}
            preset={activePreset}
            hall={layout.hall}
            transitionNonce={transitionNonce}
            reducedMotion={reducedMotion}
          />
        </Suspense>
      </Canvas>
    </motion.div>
  );
};
