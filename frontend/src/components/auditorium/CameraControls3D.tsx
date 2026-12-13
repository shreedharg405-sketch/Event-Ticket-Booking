import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import type { CameraPreset, HallDimensions } from './seatLayout3D';

export interface CameraControlsHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
}

interface CameraControls3DProps {
  preset: CameraPreset;
  hall: HallDimensions;
  transitionNonce: number;
  reducedMotion: boolean;
}

function clampPositionInsideHall(pos: THREE.Vector3, hall: HallDimensions): void {
  const zMin = hall.stageZ - 2.2;
  const zMax = hall.backZ - 0.15;
  pos.z = THREE.MathUtils.clamp(pos.z, zMin, zMax);

  const t = THREE.MathUtils.clamp((pos.z - zMin) / Math.max(1, zMax - zMin), 0, 1);
  const maxHalfX =
    THREE.MathUtils.lerp(hall.frontHalfWidth, hall.backHalfWidth, t) - 0.25;
  pos.x = THREE.MathUtils.clamp(pos.x, -maxHalfX, maxHalfX);
  pos.y = THREE.MathUtils.clamp(pos.y, 1.0, Math.max(16, hall.ceilingHeight + 7));
}

function clampTargetInsideHall(target: THREE.Vector3, hall: HallDimensions): void {
  const zMin = hall.stageZ - 1.4;
  const zMax = hall.backZ - 0.4;
  target.z = THREE.MathUtils.clamp(target.z, zMin, zMax);
  target.x = THREE.MathUtils.clamp(
    target.x,
    -(hall.backHalfWidth - 0.6),
    hall.backHalfWidth - 0.6
  );
  target.y = THREE.MathUtils.clamp(target.y, 0.2, 5.0);
}

export const CameraControls3D = forwardRef<CameraControlsHandle, CameraControls3DProps>(
  ({ preset, hall, transitionNonce, reducedMotion }, ref) => {
    const controlsRef = useRef<OrbitControlsImpl>(null);
    const { camera } = useThree();

    const desiredPos = useRef(new THREE.Vector3(...preset.position));
    const desiredTarget = useRef(new THREE.Vector3(...preset.target));
    const transitioning = useRef(false);

    const maxZoomDistance = Math.min(
      21,
      Math.max(14, (hall.backZ - hall.stageZ) * 0.85)
    );

    useEffect(() => {
      desiredPos.current.set(...preset.position);
      desiredTarget.current.set(...preset.target);
      clampPositionInsideHall(desiredPos.current, hall);

      if (reducedMotion) {
        camera.position.copy(desiredPos.current);
        if (controlsRef.current) {
          controlsRef.current.target.copy(desiredTarget.current);
          controlsRef.current.update();
        }
        transitioning.current = false;
        return;
      }

      transitioning.current = true;
    }, [preset, hall, transitionNonce, camera, reducedMotion]);

    useImperativeHandle(ref, () => ({
      zoomIn: () => {
        if (!controlsRef.current) return;
        const target = controlsRef.current.target;
        const offset = camera.position.clone().sub(target);
        const nextLen = Math.max(4.5, offset.length() * 0.8);
        offset.setLength(nextLen);
        desiredTarget.current.copy(target);
        desiredPos.current.copy(target).add(offset);
        clampPositionInsideHall(desiredPos.current, hall);
        if (reducedMotion) {
          camera.position.copy(desiredPos.current);
          controlsRef.current.update();
        } else {
          transitioning.current = true;
        }
      },
      zoomOut: () => {
        if (!controlsRef.current) return;
        const target = controlsRef.current.target;
        const offset = camera.position.clone().sub(target);
        const nextLen = Math.min(maxZoomDistance, offset.length() * 1.25);
        offset.setLength(nextLen);
        desiredTarget.current.copy(target);
        desiredPos.current.copy(target).add(offset);
        clampPositionInsideHall(desiredPos.current, hall);
        if (reducedMotion) {
          camera.position.copy(desiredPos.current);
          controlsRef.current.update();
        } else {
          transitioning.current = true;
        }
      },
      resetView: () => {
        desiredPos.current.set(...preset.position);
        desiredTarget.current.set(...preset.target);
        clampPositionInsideHall(desiredPos.current, hall);
        if (reducedMotion && controlsRef.current) {
          camera.position.copy(desiredPos.current);
          controlsRef.current.target.copy(desiredTarget.current);
          controlsRef.current.update();
        } else {
          transitioning.current = true;
        }
      }
    }));

    useFrame((_, delta) => {
      if (!controlsRef.current) return;

      if (transitioning.current) {
        const step = Math.min(1, delta * 4.8);
        camera.position.lerp(desiredPos.current, step);
        controlsRef.current.target.lerp(desiredTarget.current, step);
        controlsRef.current.update();

        if (
          camera.position.distanceTo(desiredPos.current) < 0.08 &&
          controlsRef.current.target.distanceTo(desiredTarget.current) < 0.08
        ) {
          camera.position.copy(desiredPos.current);
          controlsRef.current.target.copy(desiredTarget.current);
          controlsRef.current.update();
          transitioning.current = false;
        }
      }

      // Always keep the camera and target comfortably inside the auditorium hall walls
      const prevX = camera.position.x;
      const prevY = camera.position.y;
      const prevZ = camera.position.z;
      clampPositionInsideHall(camera.position, hall);
      clampTargetInsideHall(controlsRef.current.target, hall);
      if (
        camera.position.x !== prevX ||
        camera.position.y !== prevY ||
        camera.position.z !== prevZ
      ) {
        controlsRef.current.update();
      }
    });

    return (
      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableRotate
        enablePan
        enableZoom
        autoRotate={false}
        enableDamping={!reducedMotion}
        dampingFactor={0.07}
        screenSpacePanning
        minDistance={3.8}
        maxDistance={maxZoomDistance}
        minPolarAngle={0.08}
        maxPolarAngle={Math.PI / 2 - 0.06}
        touches={{
          ONE: THREE.TOUCH.ROTATE,
          TWO: THREE.TOUCH.DOLLY_PAN
        }}
        onStart={() => {
          transitioning.current = false;
        }}
      />
    );
  }
);

CameraControls3D.displayName = 'CameraControls3D';
