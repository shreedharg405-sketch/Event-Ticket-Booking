import React, { useMemo, useRef, useState } from 'react';
import { Html } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { EventSeatItem } from '../../types';
import { NO_RAYCAST, type SeatLayoutNode } from './seatLayout3D';

interface Seat3DProps {
  node: SeatLayoutNode;
  isSelected: boolean;
  isFocused: boolean;
  reducedMotion: boolean;
  onToggleSeat: (seat: EventSeatItem) => void;
}

const HITBOX_GEO = new THREE.BoxGeometry(0.86, 0.98, 0.86);
const STANCHION_GEO = new THREE.BoxGeometry(0.06, 0.36, 0.44);
const BASE_PLATE_GEO = new THREE.BoxGeometry(0.56, 0.06, 0.46);
const CUSHION_GEO = new THREE.BoxGeometry(0.58, 0.13, 0.5);
const BOLSTER_GEO = new THREE.CylinderGeometry(0.065, 0.065, 0.58, 12);
const BACK_SHELL_GEO = new THREE.BoxGeometry(0.6, 0.56, 0.06);
const BACK_PAD_GEO = new THREE.BoxGeometry(0.54, 0.5, 0.08);
const HEADREST_GEO = new THREE.CylinderGeometry(0.058, 0.058, 0.6, 12);
const ARMREST_GEO = new THREE.BoxGeometry(0.085, 0.075, 0.46);
const ACCESSIBLE_PAD_GEO = new THREE.BoxGeometry(0.92, 0.035, 0.92);
const OUTLINE_RING_GEO = new THREE.RingGeometry(0.42, 0.5, 28);

const MAX_CLICK_DRAG_PX = 8;

interface SeatPalette {
  upholstery: string;
  emissive: string;
  emissiveIntensity: number;
  shell: string;
  armrest: string;
}

function getSeatPalette(
  node: SeatLayoutNode,
  isSelected: boolean,
  hovered: boolean
): SeatPalette {
  const { seat, tier } = node;
  const isAvailable = seat.status === 'AVAILABLE';
  const isHeldByMe = seat.status === 'HELD' && Boolean(seat.heldByCurrentUser);
  const ivoryShell = tier === 'VIP' ? '#F3ECE0' : '#EAE2D3';

  if (isSelected) {
    return {
      upholstery: '#3478F6',
      emissive: '#2563EB',
      emissiveIntensity: hovered ? 0.42 : 0.28,
      shell: '#F7F3EA',
      armrest: tier === 'VIP' ? '#C49A52' : '#26364A'
    };
  }

  if (isHeldByMe) {
    return {
      upholstery: '#E5AC35',
      emissive: '#D97706',
      emissiveIntensity: 0.2,
      shell: ivoryShell,
      armrest: '#B88A46'
    };
  }

  if (seat.status === 'HELD') {
    return {
      upholstery: '#929BA7',
      emissive: '#000000',
      emissiveIntensity: 0,
      shell: '#DED7C9',
      armrest: '#7C8594'
    };
  }

  if (seat.status === 'BOOKED') {
    return {
      upholstery: '#D96B78',
      emissive: '#BE123C',
      emissiveIntensity: 0.06,
      shell: '#E2DACE',
      armrest: '#A85460'
    };
  }

  if (isAvailable) {
    return {
      upholstery: hovered ? '#28C08B' : '#20A879',
      emissive: '#14855E',
      emissiveIntensity: hovered ? 0.32 : 0.12,
      shell: ivoryShell,
      armrest: tier === 'VIP' ? '#C49A52' : '#B8A88E'
    };
  }

  return {
    upholstery: '#929BA7',
    emissive: '#000000',
    emissiveIntensity: 0,
    shell: '#DED7C9',
    armrest: '#7C8594'
  };
}

export const Seat3D: React.FC<Seat3DProps> = ({
  node,
  isSelected,
  isFocused,
  reducedMotion,
  onToggleSeat
}) => {
  const [hovered, setHovered] = useState(false);
  const animatedGroupRef = useRef<THREE.Group>(null);
  const pulseRingRef = useRef<THREE.Mesh>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const lastToggleMsRef = useRef(0);

  const isAvailable = node.seat.status === 'AVAILABLE';
  const isVip = node.tier === 'VIP';

  const palette = useMemo(
    () => getSeatPalette(node, isSelected, hovered || isFocused),
    [node, isSelected, hovered, isFocused]
  );

  useFrame(({ clock }, delta) => {
    const targetY = isSelected ? 0.24 : (hovered || isFocused) && isAvailable ? 0.11 : 0;
    const targetScale = isSelected ? 1.06 : (hovered || isFocused) && isAvailable ? 1.035 : 1;

    if (animatedGroupRef.current) {
      if (reducedMotion) {
        animatedGroupRef.current.position.y = targetY;
        animatedGroupRef.current.scale.setScalar(targetScale);
      } else {
        const factor = Math.min(1, delta * 12);
        animatedGroupRef.current.position.y = THREE.MathUtils.lerp(
          animatedGroupRef.current.position.y,
          targetY,
          factor
        );
        const nextScale = THREE.MathUtils.lerp(
          animatedGroupRef.current.scale.x,
          targetScale,
          factor
        );
        animatedGroupRef.current.scale.setScalar(nextScale);
      }
    }

    if (pulseRingRef.current && (isSelected || isFocused)) {
      const t = clock.getElapsedTime();
      const s = reducedMotion ? 1.04 : 1.02 + Math.sin(t * 4) * 0.045;
      pulseRingRef.current.scale.set(s, s, 1);
    }
  });

  const triggerToggle = () => {
    lastToggleMsRef.current = performance.now();
    onToggleSeat(node.seat);
  };

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(true);
    document.body.style.cursor = isAvailable ? 'pointer' : 'not-allowed';
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(false);
    pointerDownPosRef.current = null;
    document.body.style.cursor = 'auto';
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    pointerDownPosRef.current = {
      x: e.nativeEvent.clientX,
      y: e.nativeEvent.clientY
    };
  };

  const handlePointerUp = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const down = pointerDownPosRef.current;
    pointerDownPosRef.current = null;
    if (!down) return;

    const distance = Math.hypot(
      e.nativeEvent.clientX - down.x,
      e.nativeEvent.clientY - down.y
    );
    if (distance <= MAX_CLICK_DRAG_PX) {
      triggerToggle();
    }
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (performance.now() - lastToggleMsRef.current > 250) {
      triggerToggle();
    }
  };

  return (
    <group
      position={node.position}
      rotation={[0, node.rotationY, 0]}
      name={`seat-group-${node.seat.seatLabel}`}
    >
      {node.isAccessible && (
        <mesh
          geometry={ACCESSIBLE_PAD_GEO}
          position={[0, 0.018, 0.02]}
          raycast={NO_RAYCAST}
          receiveShadow
        >
          <meshStandardMaterial
            color="#3478F6"
            emissive="#2563EB"
            emissiveIntensity={0.14}
            roughness={0.55}
          />
        </mesh>
      )}

      {(isSelected || isFocused) && (
        <mesh
          ref={pulseRingRef}
          geometry={OUTLINE_RING_GEO}
          position={[0, 0.025, 0.04]}
          rotation={[-Math.PI / 2, 0, 0]}
          raycast={NO_RAYCAST}
        >
          <meshBasicMaterial
            color={isSelected ? '#3478F6' : '#B88A46'}
            transparent
            opacity={0.95}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      <group ref={animatedGroupRef}>
        <mesh
          geometry={HITBOX_GEO}
          position={[0, 0.46, 0.02]}
          name={`seat-hitbox-${node.seat.seatLabel}`}
          userData={{
            seatId: node.seat.id,
            seatLabel: node.seat.seatLabel,
            status: node.seat.status
          }}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onClick={handleClick}
        >
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>

        <mesh
          geometry={STANCHION_GEO}
          position={[-0.31, 0.18, 0.02]}
          raycast={NO_RAYCAST}
          castShadow
        >
          <meshStandardMaterial color={palette.shell} roughness={0.48} metalness={0.12} />
        </mesh>
        <mesh
          geometry={STANCHION_GEO}
          position={[0.31, 0.18, 0.02]}
          raycast={NO_RAYCAST}
          castShadow
        >
          <meshStandardMaterial color={palette.shell} roughness={0.48} metalness={0.12} />
        </mesh>

        <mesh
          geometry={BASE_PLATE_GEO}
          position={[0, 0.15, 0.02]}
          raycast={NO_RAYCAST}
          receiveShadow
        >
          <meshStandardMaterial color={palette.shell} roughness={0.5} metalness={0.1} />
        </mesh>

        <mesh
          geometry={CUSHION_GEO}
          position={[0, 0.24, 0.04]}
          raycast={NO_RAYCAST}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={palette.upholstery}
            emissive={palette.emissive}
            emissiveIntensity={palette.emissiveIntensity}
            roughness={0.46}
            metalness={0.06}
          />
        </mesh>

        <mesh
          geometry={BOLSTER_GEO}
          position={[0, 0.24, 0.29]}
          rotation={[0, 0, Math.PI / 2]}
          raycast={NO_RAYCAST}
          castShadow
        >
          <meshStandardMaterial
            color={palette.upholstery}
            emissive={palette.emissive}
            emissiveIntensity={palette.emissiveIntensity}
            roughness={0.46}
            metalness={0.06}
          />
        </mesh>

        <group position={[0, 0.54, -0.21]} rotation={[-0.14, 0, 0]}>
          <mesh
            geometry={BACK_SHELL_GEO}
            position={[0, 0, -0.04]}
            raycast={NO_RAYCAST}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial color={palette.shell} roughness={0.46} metalness={0.1} />
          </mesh>

          <mesh
            geometry={BACK_PAD_GEO}
            position={[0, 0.01, 0.02]}
            raycast={NO_RAYCAST}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              color={palette.upholstery}
              emissive={palette.emissive}
              emissiveIntensity={palette.emissiveIntensity}
              roughness={0.48}
              metalness={0.06}
            />
          </mesh>

          <mesh
            geometry={HEADREST_GEO}
            position={[0, 0.28, -0.01]}
            rotation={[0, 0, Math.PI / 2]}
            raycast={NO_RAYCAST}
            castShadow
          >
            <meshStandardMaterial
              color={isVip && !isSelected ? '#C49A52' : palette.shell}
              emissive={isVip && !isSelected ? '#9A7432' : '#000000'}
              emissiveIntensity={isVip && !isSelected ? 0.18 : 0}
              metalness={isVip ? 0.65 : 0.12}
              roughness={isVip ? 0.28 : 0.45}
            />
          </mesh>
        </group>

        <mesh
          geometry={ARMREST_GEO}
          position={[-0.33, 0.37, 0.02]}
          raycast={NO_RAYCAST}
          castShadow
        >
          <meshStandardMaterial
            color={palette.armrest}
            metalness={isVip ? 0.68 : 0.25}
            roughness={isVip ? 0.28 : 0.44}
          />
        </mesh>
        <mesh
          geometry={ARMREST_GEO}
          position={[0.33, 0.37, 0.02]}
          raycast={NO_RAYCAST}
          castShadow
        >
          <meshStandardMaterial
            color={palette.armrest}
            metalness={isVip ? 0.68 : 0.25}
            roughness={isVip ? 0.28 : 0.44}
          />
        </mesh>
      </group>

      {(isSelected || isFocused) && (
        <Html
          position={[0, 1.08, 0]}
          center
          zIndexRange={[40, 20]}
          wrapperClass="pointer-events-none"
          style={{ pointerEvents: 'none' }}
        >
          <span
            className={`pointer-events-none inline-block select-none whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-extrabold tracking-wide shadow-md ${
              isSelected
                ? 'border-white/80 bg-[#3478F6] text-white'
                : 'border-[#D4AF37] bg-[#7B1E2B] text-white'
            }`}
          >
            {node.seat.seatLabel}
          </span>
        </Html>
      )}
    </group>
  );
};
