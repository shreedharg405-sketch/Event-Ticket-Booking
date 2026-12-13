import React, { useRef } from 'react';
import { Html } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { NO_RAYCAST, type HallDimensions } from './seatLayout3D';

interface Stage3DProps {
  hall: HallDimensions;
  eventName: string;
  reducedMotion: boolean;
}

const MONITOR_POSITIONS: [number, number, number][] = [
  [-3.8, 0.82, 2.62],
  [-1.9, 0.82, 2.98],
  [0, 0.82, 3.1],
  [1.9, 0.82, 2.98],
  [3.8, 0.82, 2.62]
];

export const Stage3D: React.FC<Stage3DProps> = ({
  hall,
  eventName,
  reducedMotion
}) => {
  const leftBeamRef = useRef<THREE.Mesh>(null);
  const rightBeamRef = useRef<THREE.Mesh>(null);
  const centerGlowRef = useRef<THREE.PointLight>(null);

  const stageWidth = hall.frontHalfWidth * 2 + 0.4;
  const backdropHeight = Math.max(5.6, hall.ceilingHeight - 1.6);

  useFrame(({ clock }) => {
    if (reducedMotion) return;
    const t = clock.getElapsedTime();
    if (leftBeamRef.current) {
      leftBeamRef.current.rotation.z = -0.18 + Math.sin(t * 0.55) * 0.05;
    }
    if (rightBeamRef.current) {
      rightBeamRef.current.rotation.z = 0.18 - Math.sin(t * 0.55) * 0.05;
    }
    if (centerGlowRef.current) {
      centerGlowRef.current.intensity = 1.85 + Math.sin(t * 1.2) * 0.18;
    }
  });

  return (
    <group position={[0, 0, hall.stageZ]}>
      {/* Full-Width Warm Blonde Oak Concert Stage Platform */}
      <mesh position={[0, 0.36, -0.4]} raycast={NO_RAYCAST} receiveShadow>
        <boxGeometry args={[stageWidth, 0.72, 4.3]} />
        <meshStandardMaterial color="#E6D9BE" roughness={0.38} metalness={0.08} />
      </mesh>

      {/* Curved Elliptical Blonde Oak Stage Apron */}
      <mesh
        position={[0, 0.35, 1.4]}
        scale={[1.4, 1, 0.48]}
        raycast={NO_RAYCAST}
        receiveShadow
      >
        <cylinderGeometry
          args={[4.2, 4.3, 0.7, 48, 1, false, -Math.PI / 2, Math.PI]}
        />
        <meshStandardMaterial color="#EADEC5" roughness={0.36} metalness={0.08} />
      </mesh>

      {/* Deep Navy Stage Fascia Skirt */}
      <mesh position={[0, 0.2, 1.4]} scale={[1.4, 1, 0.48]} raycast={NO_RAYCAST}>
        <cylinderGeometry
          args={[4.28, 4.35, 0.38, 48, 1, true, -Math.PI / 2, Math.PI]}
        />
        <meshStandardMaterial color="#26364A" roughness={0.5} metalness={0.22} />
      </mesh>

      {/* Luxury Gold Stage Apron Rim */}
      <mesh position={[0, 0.71, 1.4]} scale={[1.4, 1, 0.48]} raycast={NO_RAYCAST}>
        <cylinderGeometry
          args={[4.22, 4.22, 0.075, 48, 1, true, -Math.PI / 2, Math.PI]}
        />
        <meshStandardMaterial
          color="#B88A46"
          emissive="#9A722C"
          emissiveIntensity={0.25}
          metalness={0.78}
          roughness={0.22}
        />
      </mesh>

      {/* Stage Floor Acoustic Monitors */}
      {MONITOR_POSITIONS.map((pos, idx) => (
        <mesh
          key={idx}
          position={pos}
          rotation={[0.35, 0, 0]}
          raycast={NO_RAYCAST}
          castShadow
        >
          <boxGeometry args={[0.58, 0.22, 0.34]} />
          <meshStandardMaterial color="#26364A" roughness={0.48} metalness={0.28} />
        </mesh>
      ))}

      {/* Symphony Conductor Podium & Brass Rail Accent */}
      <group position={[0, 0.78, 1.4]}>
        <mesh raycast={NO_RAYCAST} castShadow>
          <boxGeometry args={[1.45, 0.16, 1.15]} />
          <meshStandardMaterial color="#26364A" roughness={0.45} metalness={0.2} />
        </mesh>
        <mesh position={[0, 0.09, 0]} raycast={NO_RAYCAST}>
          <boxGeometry args={[1.49, 0.03, 1.19]} />
          <meshStandardMaterial color="#B88A46" metalness={0.75} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.56, 0.36]} raycast={NO_RAYCAST}>
          <cylinderGeometry args={[0.04, 0.06, 0.85, 10]} />
          <meshStandardMaterial color="#B88A46" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.98, 0.36]} rotation={[-0.35, 0, 0]} raycast={NO_RAYCAST}>
          <boxGeometry args={[0.62, 0.04, 0.42]} />
          <meshStandardMaterial color="#26364A" roughness={0.4} metalness={0.25} />
        </mesh>
      </group>

      {/* Deep Navy Architectural Acoustic Stage Backdrop */}
      <mesh
        position={[0, backdropHeight / 2 + 0.35, -2.45]}
        raycast={NO_RAYCAST}
        receiveShadow
      >
        <planeGeometry args={[stageWidth, backdropHeight]} />
        <meshStandardMaterial color="#26364A" roughness={0.58} metalness={0.16} />
      </mesh>

      {/* Luxury Gold Acoustic Fluted Ribs & Golden Backdrop Frame */}
      {[-6.4, -4.8, -3.2, -1.6, 0, 1.6, 3.2, 4.8, 6.4].map((rx) => (
        <mesh key={rx} position={[rx, backdropHeight / 2 + 0.35, -2.4]} raycast={NO_RAYCAST}>
          <planeGeometry args={[0.1, backdropHeight - 0.6]} />
          <meshStandardMaterial color="#B88A46" metalness={0.76} roughness={0.26} />
        </mesh>
      ))}
      <mesh position={[0, backdropHeight + 0.2, -2.38]} raycast={NO_RAYCAST}>
        <planeGeometry args={[stageWidth - 0.4, 0.16]} />
        <meshStandardMaterial color="#B88A46" metalness={0.78} roughness={0.24} />
      </mesh>

      {/* Angled Acoustic Side Reflector Wings */}
      <mesh
        position={[-(hall.frontHalfWidth - 0.55), backdropHeight / 2 + 0.35, -0.5]}
        rotation={[0, Math.PI / 2 - 0.24, 0]}
        raycast={NO_RAYCAST}
      >
        <planeGeometry args={[4.4, backdropHeight]} />
        <meshStandardMaterial color="#26364A" roughness={0.56} metalness={0.18} />
      </mesh>
      <mesh
        position={[hall.frontHalfWidth - 0.55, backdropHeight / 2 + 0.35, -0.5]}
        rotation={[0, -Math.PI / 2 + 0.24, 0]}
        raycast={NO_RAYCAST}
      >
        <planeGeometry args={[4.4, backdropHeight]} />
        <meshStandardMaterial color="#26364A" roughness={0.56} metalness={0.18} />
      </mesh>

      {/* Proscenium Luxury Gold Columns */}
      <mesh
        position={[-(hall.frontHalfWidth - 0.15), backdropHeight / 2 + 0.35, 1.55]}
        raycast={NO_RAYCAST}
        castShadow
      >
        <boxGeometry args={[0.52, backdropHeight + 0.4, 0.72]} />
        <meshStandardMaterial color="#B88A46" metalness={0.74} roughness={0.26} />
      </mesh>
      <mesh
        position={[hall.frontHalfWidth - 0.15, backdropHeight / 2 + 0.35, 1.55]}
        raycast={NO_RAYCAST}
        castShadow
      >
        <boxGeometry args={[0.52, backdropHeight + 0.4, 0.72]} />
        <meshStandardMaterial color="#B88A46" metalness={0.74} roughness={0.26} />
      </mesh>

      {/* Overhead Stage Proscenium Canopy */}
      <mesh
        position={[0, backdropHeight + 0.42, 0.2]}
        rotation={[Math.PI / 2, 0, 0]}
        raycast={NO_RAYCAST}
      >
        <planeGeometry args={[stageWidth, 3.8]} />
        <meshStandardMaterial color="#26364A" roughness={0.46} metalness={0.24} />
      </mesh>
      <mesh position={[0, backdropHeight + 0.22, 2.05]} raycast={NO_RAYCAST}>
        <planeGeometry args={[stageWidth, 0.16]} />
        <meshStandardMaterial color="#B88A46" metalness={0.8} roughness={0.22} />
      </mesh>

      {/* Warm Stage Spotlights */}
      <mesh
        ref={leftBeamRef}
        position={[-3.6, 3.6, -0.2]}
        rotation={[0.14, 0, -0.18]}
        raycast={NO_RAYCAST}
      >
        <coneGeometry args={[2.1, 5.6, 24, 1, true]} />
        <meshBasicMaterial
          color="#FFE8AD"
          transparent
          opacity={0.1}
          depthWrite={false}
          side={2}
        />
      </mesh>
      <mesh
        ref={rightBeamRef}
        position={[3.6, 3.6, -0.2]}
        rotation={[0.14, 0, 0.18]}
        raycast={NO_RAYCAST}
      >
        <coneGeometry args={[2.1, 5.6, 24, 1, true]} />
        <meshBasicMaterial
          color="#FFE8AD"
          transparent
          opacity={0.1}
          depthWrite={false}
          side={2}
        />
      </mesh>

      <pointLight
        ref={centerGlowRef}
        position={[0, 4.9, 1.1]}
        color="#FFF2CF"
        intensity={1.85}
        distance={24}
        decay={1.4}
      />

      {/* Crisp High-Contrast Stage Label */}
      <Html
        position={[0, 4.05, -2.0]}
        center
        wrapperClass="pointer-events-none"
        style={{ pointerEvents: 'none' }}
      >
        <div className="pointer-events-none select-none rounded-full border border-[#B88A46] bg-white/95 px-4 py-1 text-center shadow-lg backdrop-blur-sm">
          <p className="text-[10px] font-extrabold uppercase tracking-[0.28em] text-[#B88A46]">
            STAGE
          </p>
          <p className="max-w-[220px] truncate text-[11px] font-bold text-[#273449]">
            {eventName}
          </p>
        </div>
      </Html>
    </group>
  );
};
