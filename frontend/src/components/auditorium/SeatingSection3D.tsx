import React, { useMemo } from 'react';
import { Html } from '@react-three/drei';
import type { EventSeatItem } from '../../types';
import { Seat3D } from './Seat3D';
import { NO_RAYCAST, type AuditoriumLayout, type SeatTier } from './seatLayout3D';

interface SeatingSection3DProps {
  layout: AuditoriumLayout;
  selectedIds: number[];
  focusedSeatId: number | null;
  activeTierFilter: SeatTier | 'ALL';
  reducedMotion: boolean;
  onToggleSeat: (seat: EventSeatItem) => void;
}

export const SeatingSection3D: React.FC<SeatingSection3DProps> = ({
  layout,
  selectedIds,
  focusedSeatId,
  activeTierFilter,
  reducedMotion,
  onToggleSeat
}) => {
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const tierAnchors = useMemo(() => {
    const anchors: Partial<Record<SeatTier, [number, number, number]>> = {};
    for (const tier of ['VIP', 'Gold', 'Standard'] as SeatTier[]) {
      const centerNodes = layout.nodes.filter(
        (n) => n.tier === tier && n.wing === 'center'
      );
      const source =
        centerNodes.length > 0
          ? centerNodes
          : layout.nodes.filter((n) => n.tier === tier);
      if (source.length > 0) {
        const first = source[0];
        anchors[tier] = [0, first.position[1] + 0.12, first.position[2] - 0.72];
      }
    }
    return anchors;
  }, [layout.nodes]);

  return (
    <group>
      {/* Stepped Champagne & Luxury Gold Aisle Stairways */}
      {layout.aisles.map((aisle) =>
        aisle.steps.map((step, idx) => (
          <group
            key={`${aisle.id}-${idx}`}
            position={step.position}
            rotation={[0, step.rotationY, 0]}
          >
            <mesh rotation={[-Math.PI / 2, 0, 0]} raycast={NO_RAYCAST} receiveShadow>
              <planeGeometry args={[step.width, step.length]} />
              <meshStandardMaterial color="#C6BAA4" roughness={0.78} metalness={0.05} />
            </mesh>
            <mesh
              position={[-step.width / 2 + 0.035, 0.008, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              raycast={NO_RAYCAST}
            >
              <planeGeometry args={[0.04, step.length]} />
              <meshStandardMaterial color="#B88A46" metalness={0.68} roughness={0.28} />
            </mesh>
            <mesh
              position={[step.width / 2 - 0.035, 0.008, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              raycast={NO_RAYCAST}
            >
              <planeGeometry args={[0.04, step.length]} />
              <meshStandardMaterial color="#B88A46" metalness={0.68} roughness={0.28} />
            </mesh>
          </group>
        ))
      )}

      {/* High-Contrast Section Markers */}
      {(['VIP', 'Gold', 'Standard'] as SeatTier[]).map((tier) => {
        const anchor = tierAnchors[tier];
        if (!anchor) return null;
        const isHighlighted = activeTierFilter === tier;
        return (
          <Html
            key={tier}
            position={[anchor[0], anchor[1] - 0.05, anchor[2]]}
            center
            zIndexRange={[5, 0]}
            wrapperClass="pointer-events-none"
            style={{ pointerEvents: 'none' }}
          >
            <div
              className={`pointer-events-none select-none whitespace-nowrap rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider shadow-sm transition ${
                isHighlighted
                  ? 'border-[#D4AF37] bg-[#7B1E2B] text-white'
                  : 'border-[#E2E5E9] bg-white/90 text-[#273449]'
              }`}
            >
              {tier}
            </div>
          </Html>
        );
      })}

      {/* Individual 3D Theatre Chairs */}
      {layout.nodes.map((node) => (
        <Seat3D
          key={node.seat.id}
          node={node}
          isSelected={selectedSet.has(node.seat.id)}
          isFocused={focusedSeatId === node.seat.id}
          reducedMotion={reducedMotion}
          onToggleSeat={onToggleSeat}
        />
      ))}
    </group>
  );
};
