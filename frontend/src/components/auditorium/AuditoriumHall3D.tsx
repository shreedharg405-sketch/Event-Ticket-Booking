import React, { useMemo } from 'react';
import * as THREE from 'three';
import {
  NO_RAYCAST,
  type AuditoriumLayout,
  type RowRiserSpec
} from './seatLayout3D';

interface AuditoriumHall3DProps {
  layout: AuditoriumLayout;
}

function createRiserGeometry(riser: RowRiserSpec): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  const segments = 36;
  const half = riser.arcHalfAngle;

  for (let i = 0; i <= segments; i += 1) {
    const a = -half + (i / segments) * (half * 2);
    const x = Math.sin(a) * riser.innerRadius;
    const y = -Math.cos(a) * riser.innerRadius;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }

  for (let i = segments; i >= 0; i -= 1) {
    const a = -half + (i / segments) * (half * 2);
    const x = Math.sin(a) * riser.outerRadius;
    const y = -Math.cos(a) * riser.outerRadius;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: riser.topY,
    bevelEnabled: false,
    curveSegments: 12
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

function createStepTrimGeometry(riser: RowRiserSpec): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const segments = 36;
  const half = riser.arcHalfAngle;
  const rIn = riser.innerRadius;
  const rOut = riser.innerRadius + 0.055;

  for (let i = 0; i <= segments; i += 1) {
    const a = -half + (i / segments) * (half * 2);
    const x = Math.sin(a) * rIn;
    const y = -Math.cos(a) * rIn;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  for (let i = segments; i >= 0; i -= 1) {
    const a = -half + (i / segments) * (half * 2);
    const x = Math.sin(a) * rOut;
    const y = -Math.cos(a) * rOut;
    shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: false
  });
  geo.rotateX(-Math.PI / 2);
  return geo;
}

export const AuditoriumHall3D: React.FC<AuditoriumHall3DProps> = ({ layout }) => {
  const { hall, risers } = layout;

  const riserMeshes = useMemo(
    () =>
      risers.map((riser) => ({
        riser,
        geo: createRiserGeometry(riser),
        trimGeo: createStepTrimGeometry(riser)
      })),
    [risers]
  );

  const wallMetrics = useMemo(() => {
    const zStart = hall.stageZ - 2.6;
    const zEnd = hall.backZ + 0.4;
    const dz = zEnd - zStart;
    const dx = hall.backHalfWidth - hall.frontHalfWidth;
    const length = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, dz);
    const midX = (hall.frontHalfWidth + hall.backHalfWidth) / 2;
    const midZ = (zStart + zEnd) / 2;

    const ribs = [0.14, 0.28, 0.42, 0.56, 0.7, 0.84].map((t) => ({
      t,
      x: hall.frontHalfWidth + dx * t,
      z: zStart + dz * t,
      halfSpan: hall.frontHalfWidth + dx * t
    }));

    return { zStart, zEnd, dz, length, yaw, midX, midZ, ribs };
  }, [hall]);

  const floorWidth = hall.backHalfWidth * 2 + 2.4;
  const floorLength = wallMetrics.dz + 2.4;

  return (
    <group>
      {/* Champagne Beige Main Auditorium Floor */}
      <mesh
        position={[0, -0.04, wallMetrics.midZ]}
        raycast={NO_RAYCAST}
        receiveShadow
      >
        <boxGeometry args={[floorWidth, 0.08, floorLength]} />
        <meshStandardMaterial color="#D8D0C2" roughness={0.82} metalness={0.04} />
      </mesh>

      {/* Solid Stepped Curved Terrace Risers Beneath Every Row */}
      {riserMeshes.map(({ riser, geo, trimGeo }) => (
        <group key={riser.rowIndex}>
          <mesh
            geometry={geo}
            position={[0, 0, hall.arcOriginZ]}
            raycast={NO_RAYCAST}
            receiveShadow
          >
            <meshStandardMaterial
              color={riser.rowIndex % 2 === 0 ? '#D8D0C2' : '#D0C7B7'}
              roughness={0.78}
              metalness={0.04}
            />
          </mesh>
          <mesh
            geometry={trimGeo}
            position={[0, riser.topY - 0.01, hall.arcOriginZ]}
            raycast={NO_RAYCAST}
          >
            <meshStandardMaterial
              color="#B88A46"
              metalness={0.62}
              roughness={0.32}
            />
          </mesh>
        </group>
      ))}

      {/* Left & Right Tapered Acoustic Walls (#E8E1D5) */}
      <group
        position={[-wallMetrics.midX, hall.ceilingHeight / 2, wallMetrics.midZ]}
        rotation={[0, Math.PI / 2 - wallMetrics.yaw, 0]}
      >
        <mesh raycast={NO_RAYCAST} receiveShadow>
          <planeGeometry args={[wallMetrics.length, hall.ceilingHeight]} />
          <meshStandardMaterial color="#E8E1D5" roughness={0.72} metalness={0.05} />
        </mesh>
      </group>

      <group
        position={[wallMetrics.midX, hall.ceilingHeight / 2, wallMetrics.midZ]}
        rotation={[0, -Math.PI / 2 + wallMetrics.yaw, 0]}
      >
        <mesh raycast={NO_RAYCAST} receiveShadow>
          <planeGeometry args={[wallMetrics.length, hall.ceilingHeight]} />
          <meshStandardMaterial color="#E8E1D5" roughness={0.72} metalness={0.05} />
        </mesh>
      </group>

      {/* Side Acoustic Wall Fluted Pilasters, Gold Trim & Warm Sconces */}
      {wallMetrics.ribs.map((rib, idx) => (
        <group key={idx}>
          <group
            position={[-rib.x + 0.12, hall.ceilingHeight * 0.48, rib.z]}
            rotation={[0, -wallMetrics.yaw, 0]}
          >
            <mesh raycast={NO_RAYCAST}>
              <boxGeometry args={[0.26, hall.ceilingHeight * 0.92, 0.55]} />
              <meshStandardMaterial color="#DDD4C4" roughness={0.65} metalness={0.08} />
            </mesh>
            <mesh position={[0.14, 0, 0]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.04, hall.ceilingHeight * 0.88, 0.1]} />
              <meshStandardMaterial color="#B88A46" metalness={0.72} roughness={0.28} />
            </mesh>
            <mesh position={[0.15, 0.6, 0]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.05, 1.8, 0.16]} />
              <meshBasicMaterial color="#FFF3D1" />
            </mesh>
          </group>

          <group
            position={[rib.x - 0.12, hall.ceilingHeight * 0.48, rib.z]}
            rotation={[0, wallMetrics.yaw, 0]}
          >
            <mesh raycast={NO_RAYCAST}>
              <boxGeometry args={[0.26, hall.ceilingHeight * 0.92, 0.55]} />
              <meshStandardMaterial color="#DDD4C4" roughness={0.65} metalness={0.08} />
            </mesh>
            <mesh position={[-0.14, 0, 0]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.04, hall.ceilingHeight * 0.88, 0.1]} />
              <meshStandardMaterial color="#B88A46" metalness={0.72} roughness={0.28} />
            </mesh>
            <mesh position={[-0.15, 0.6, 0]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.05, 1.8, 0.16]} />
              <meshBasicMaterial color="#FFF3D1" />
            </mesh>
          </group>

          <group
            position={[-rib.x + 0.22, hall.ceilingHeight - 0.18, rib.z]}
            rotation={[0, -wallMetrics.yaw, 0]}
          >
            <mesh raycast={NO_RAYCAST}>
              <boxGeometry args={[0.32, 0.22, 2.2]} />
              <meshStandardMaterial color="#EDE6D8" roughness={0.6} metalness={0.08} />
            </mesh>
            <mesh position={[0.16, -0.06, 0]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.05, 0.08, 2.15]} />
              <meshBasicMaterial color="#FFF1C9" />
            </mesh>
          </group>
          <group
            position={[rib.x - 0.22, hall.ceilingHeight - 0.18, rib.z]}
            rotation={[0, wallMetrics.yaw, 0]}
          >
            <mesh raycast={NO_RAYCAST}>
              <boxGeometry args={[0.32, 0.22, 2.2]} />
              <meshStandardMaterial color="#EDE6D8" roughness={0.6} metalness={0.08} />
            </mesh>
            <mesh position={[-0.16, -0.06, 0]} raycast={NO_RAYCAST}>
              <boxGeometry args={[0.05, 0.08, 2.15]} />
              <meshBasicMaterial color="#FFF1C9" />
            </mesh>
          </group>
        </group>
      ))}

      {/* Rear Acoustic Gallery Wall */}
      <group
        position={[0, hall.ceilingHeight / 2, wallMetrics.zEnd]}
        rotation={[0, Math.PI, 0]}
      >
        <mesh raycast={NO_RAYCAST}>
          <planeGeometry args={[hall.backHalfWidth * 2 + 0.8, hall.ceilingHeight]} />
          <meshStandardMaterial color="#E8E1D5" roughness={0.72} />
        </mesh>
        <mesh position={[0, -hall.ceilingHeight / 2 + 1.25, 0.04]} raycast={NO_RAYCAST}>
          <planeGeometry args={[hall.backHalfWidth * 1.9, 0.08]} />
          <meshStandardMaterial color="#B88A46" metalness={0.72} roughness={0.28} />
        </mesh>
      </group>
    </group>
  );
};
