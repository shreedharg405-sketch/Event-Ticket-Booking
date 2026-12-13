import type { EventItem, EventSeatItem, SeatTier } from '../../types';

export type { SeatTier };
export type SeatWing = 'left' | 'center' | 'right';
export type SectionFocusId =
  | 'overview'
  | 'front'
  | 'rear'
  | 'left'
  | 'right'
  | 'top'
  | 'vip'
  | 'gold'
  | 'standard';

export interface SelectedSeatItem {
  seatId: number;
  seatLabel: string;
  category: SeatTier;
  section: SeatWing;
  price: number;
}

export const NO_RAYCAST = (): void => {};

export const MAX_SEATS_PER_BOOKING = 10;

export interface SeatLayoutNode {
  seat: EventSeatItem;
  tier: SeatTier;
  wing: SeatWing;
  rowIndex: number;
  rowLabel: string;
  colIndex: number;
  position: [number, number, number];
  rotationY: number;
  isAccessible: boolean;
  price: number;
}

export interface RowRiserSpec {
  rowIndex: number;
  rowLabel: string;
  tier: SeatTier;
  innerRadius: number;
  outerRadius: number;
  topY: number;
  arcHalfAngle: number;
}

export interface AisleWalkway {
  id: string;
  angleRad: number;
  steps: {
    position: [number, number, number];
    rotationY: number;
    length: number;
    width: number;
  }[];
}

export interface HallDimensions {
  arcOriginZ: number;
  stageZ: number;
  frontRadius: number;
  backRadius: number;
  backZ: number;
  maxRowHeight: number;
  frontHalfWidth: number;
  backHalfWidth: number;
  ceilingHeight: number;
}

export interface CameraPreset {
  id: SectionFocusId;
  label: string;
  subtitle: string;
  position: [number, number, number];
  target: [number, number, number];
}

export interface AuditoriumLayout {
  nodes: SeatLayoutNode[];
  risers: RowRiserSpec[];
  rowCount: number;
  stageZ: number;
  hall: HallDimensions;
  tierCounts: Record<SeatTier, { total: number; available: number }>;
  wingCounts: Record<SeatWing, { total: number; available: number }>;
  cameraPresets: CameraPreset[];
  aisles: AisleWalkway[];
}

export const STAGE_CENTER_Z = -8.6;

/**
 * Extracts row prefix from labels like "A1", "B10", "AA3". Falls back to sequential row grouping.
 */
function groupSeatsIntoRows(
  seats: EventSeatItem[]
): { rowLabel: string; seats: EventSeatItem[] }[] {
  if (seats.length === 0) return [];

  const parsed = seats.map((seat) => {
    const match = /^([A-Za-z]+)(\d+)$/.exec(seat.seatLabel.trim());
    return {
      seat,
      prefix: match ? match[1].toUpperCase() : null,
      num: match ? Number(match[2]) : null
    };
  });

  const allStandardLabels = parsed.every((p) => p.prefix !== null && p.num !== null);
  if (allStandardLabels) {
    const map = new Map<string, { seat: EventSeatItem; num: number }[]>();
    for (const item of parsed) {
      const key = item.prefix!;
      const list = map.get(key) || [];
      list.push({ seat: item.seat, num: item.num! });
      map.set(key, list);
    }

    const rows: { rowLabel: string; seats: EventSeatItem[] }[] = [];
    for (const [rowLabel, items] of map.entries()) {
      items.sort((a, b) => a.num - b.num);
      for (let i = 0; i < items.length; i += 20) {
        const chunk = items.slice(i, i + 20).map((x) => x.seat);
        const suffix =
          items.length > 20 ? `${rowLabel}${Math.floor(i / 20) + 1}` : rowLabel;
        rows.push({ rowLabel: suffix, seats: chunk });
      }
    }
    return rows;
  }

  const rows: { rowLabel: string; seats: EventSeatItem[] }[] = [];
  for (let i = 0; i < seats.length; i += 10) {
    rows.push({
      rowLabel: `R${Math.floor(i / 10) + 1}`,
      seats: seats.slice(i, i + 10)
    });
  }
  return rows;
}

export function resolveRowTier(rowIndex: number, totalRows: number): SeatTier {
  if (totalRows <= 1) return 'VIP';
  if (totalRows === 2) return rowIndex === 0 ? 'VIP' : 'Gold';
  const vipCutoff = Math.max(1, Math.floor(totalRows * 0.34));
  const goldCutoff = Math.min(
    totalRows - 1,
    Math.max(vipCutoff + 1, Math.ceil(totalRows * 0.68))
  );
  if (rowIndex < vipCutoff) return 'VIP';
  if (rowIndex < goldCutoff) return 'Gold';
  return 'Standard';
}

export function buildAuditoriumLayout(
  seats: EventSeatItem[],
  event: Pick<EventItem, 'ticketPrice'>
): AuditoriumLayout {
  const rows = groupSeatsIntoRows(seats);
  const rowCount = rows.length;
  const nodes: SeatLayoutNode[] = [];
  const risers: RowRiserSpec[] = [];

  const tierCounts: Record<SeatTier, { total: number; available: number }> = {
    VIP: { total: 0, available: 0 },
    Gold: { total: 0, available: 0 },
    Standard: { total: 0, available: 0 }
  };

  const wingCounts: Record<SeatWing, { total: number; available: number }> = {
    left: { total: 0, available: 0 },
    center: { total: 0, available: 0 },
    right: { total: 0, available: 0 }
  };

  // Arc center sits behind the stage apron so all curved rows naturally wrap around the stage
  const arcOriginZ = STAGE_CENTER_Z - 3.6;
  const baseRadius = 8.8;
  const rowDepthStep = 1.28;
  const rowHeightStep = 0.28;
  const seatArcSpacing = 0.94; // Constant physical chair-to-chair spacing along each arc

  let maxAngleReached = 0.45;
  let lastRowRadius = baseRadius;
  let maxRowElevation = 0.28;

  const leftAisleAngles: number[] = [];
  const rightAisleAngles: number[] = [];
  const aisleStepsLeft: AisleWalkway['steps'] = [];
  const aisleStepsRight: AisleWalkway['steps'] = [];

  rows.forEach((row, rowIndex) => {
    const explicitTier = row.seats.find((s) => s.tier)?.tier ?? null;
    const tier = explicitTier ?? resolveRowTier(rowIndex, rowCount);
    const count = row.seats.length;

    const crossAisleOffset =
      tier === 'Standard' ? 0.62 : tier === 'Gold' && rowCount >= 3 ? 0.26 : 0;

    const radius = baseRadius + rowIndex * rowDepthStep + crossAisleOffset;
    const elevationY = 0.22 + rowIndex * rowHeightStep + (tier === 'Standard' ? 0.16 : 0);

    lastRowRadius = radius;
    maxRowElevation = elevationY;

    // Symmetrical Left / Center / Right seating split
    const leftCount = count >= 6 ? Math.max(2, Math.floor(count * 0.28)) : count >= 3 ? 1 : 0;
    const rightCount = count >= 6 ? Math.max(2, Math.floor(count * 0.28)) : count >= 4 ? 1 : 0;
    const centerCount = count - leftCount - rightCount;

    const angularStep = seatArcSpacing / radius;
    const aisleGapRad = 1.05 / radius;
    const centerHalfAngle = ((Math.max(1, centerCount) - 1) * angularStep) / 2;
    const leftAisleAngle = -(centerHalfAngle + angularStep * 0.5 + aisleGapRad * 0.5);
    const rightAisleAngle = centerHalfAngle + angularStep * 0.5 + aisleGapRad * 0.5;

    leftAisleAngles.push(leftAisleAngle);
    rightAisleAngles.push(rightAisleAngle);

    aisleStepsLeft.push({
      position: [
        Math.sin(leftAisleAngle) * radius,
        elevationY + 0.015,
        arcOriginZ + Math.cos(leftAisleAngle) * radius
      ],
      rotationY: -leftAisleAngle,
      length: rowDepthStep + 0.22,
      width: 0.92
    });
    aisleStepsRight.push({
      position: [
        Math.sin(rightAisleAngle) * radius,
        elevationY + 0.015,
        arcOriginZ + Math.cos(rightAisleAngle) * radius
      ],
      rotationY: -rightAisleAngle,
      length: rowDepthStep + 0.22,
      width: 0.92
    });

    const outerHalfAngle =
      centerHalfAngle +
      aisleGapRad +
      Math.max(leftCount, rightCount) * angularStep +
      0.06;
    maxAngleReached = Math.max(maxAngleReached, outerHalfAngle);

    risers.push({
      rowIndex,
      rowLabel: row.rowLabel,
      tier,
      innerRadius: radius - rowDepthStep * 0.52,
      outerRadius: radius + rowDepthStep * 0.52,
      topY: elevationY,
      arcHalfAngle: outerHalfAngle + 0.06
    });

    const staggerRad = rowIndex % 2 === 1 ? angularStep * 0.14 : 0;
    const accessibleRowIdx =
      rowCount >= 3 ? Math.max(1, Math.ceil(rowCount * 0.28)) : rowCount - 1;

    row.seats.forEach((seat, colIndex) => {
      let wing: SeatWing = 'center';
      let angleRad = 0;

      if (colIndex < leftCount) {
        wing = 'left';
        const idxFromAisle = leftCount - 1 - colIndex;
        angleRad =
          -(centerHalfAngle + angularStep * 0.5 + aisleGapRad + (idxFromAisle + 0.5) * angularStep);
      } else if (colIndex < leftCount + centerCount) {
        wing = 'center';
        const cIdx = colIndex - leftCount;
        angleRad = (cIdx - (centerCount - 1) / 2) * angularStep + staggerRad;
      } else {
        wing = 'right';
        const idxFromAisle = colIndex - (leftCount + centerCount);
        angleRad =
          centerHalfAngle + angularStep * 0.5 + aisleGapRad + (idxFromAisle + 0.5) * angularStep;
      }

      const x = Math.sin(angleRad) * radius;
      const z = arcOriginZ + Math.cos(angleRad) * radius;
      const rotationY = Math.atan2(-x, STAGE_CENTER_Z - z);

      const isAccessible =
        rowIndex === accessibleRowIdx &&
        (colIndex === leftCount - 1 || colIndex === leftCount + centerCount);

      nodes.push({
        seat,
        tier,
        wing,
        rowIndex,
        rowLabel: row.rowLabel,
        colIndex,
        position: [x, elevationY, z],
        rotationY,
        isAccessible,
        price: event.ticketPrice
      });

      tierCounts[tier].total += 1;
      if (seat.status === 'AVAILABLE') tierCounts[tier].available += 1;

      wingCounts[wing].total += 1;
      if (seat.status === 'AVAILABLE') wingCounts[wing].available += 1;
    });
  });

  const avgLeftAngle =
    leftAisleAngles.length > 0
      ? leftAisleAngles.reduce((a, b) => a + b, 0) / leftAisleAngles.length
      : -0.25;
  const avgRightAngle =
    rightAisleAngles.length > 0
      ? rightAisleAngles.reduce((a, b) => a + b, 0) / rightAisleAngles.length
      : 0.25;

  const aisles: AisleWalkway[] = [
    { id: 'aisle-left', angleRad: avgLeftAngle, steps: aisleStepsLeft },
    { id: 'aisle-right', angleRad: avgRightAngle, steps: aisleStepsRight }
  ];

  const backRadius = Math.max(baseRadius + 11.5, lastRowRadius + 8.4);
  const backZ = arcOriginZ + backRadius;
  const frontHalfWidth = 8.8;
  const backHalfWidth = Math.max(10.6, Math.sin(maxAngleReached) * lastRowRadius + 4.4);
  const ceilingHeight = Math.max(8.2, maxRowElevation + 6.4);

  const hall: HallDimensions = {
    arcOriginZ,
    stageZ: STAGE_CENTER_Z,
    frontRadius: baseRadius - 1.4,
    backRadius,
    backZ,
    maxRowHeight: maxRowElevation,
    frontHalfWidth,
    backHalfWidth,
    ceilingHeight
  };

  const centerZ = (STAGE_CENTER_Z + backZ) * 0.5;
  const centerTarget: [number, number, number] = [0, 1.35, centerZ];
  const seatsCenterZ = (arcOriginZ + baseRadius + arcOriginZ + lastRowRadius) * 0.5;
  const overviewCamY = Math.max(6.4, maxRowElevation + 5.0);
  const midZ = (STAGE_CENTER_Z + lastRowRadius + arcOriginZ) * 0.44;
  const insideSideX = Math.max(7.8, backHalfWidth - 0.75);

  const cameraPresets: CameraPreset[] = [
    {
      id: 'overview',
      label: 'Full Auditorium',
      subtitle: 'Stage-to-chairs panoramic view',
      position: [0, overviewCamY, STAGE_CENTER_Z - 2.0],
      target: [0, Math.max(0.85, maxRowElevation * 0.65), seatsCenterZ + 0.6]
    },
    {
      id: 'front',
      label: 'Front',
      subtitle: 'Stage perspective',
      position: [0, 4.6, STAGE_CENTER_Z - 1.85],
      target: centerTarget
    },
    {
      id: 'rear',
      label: 'Rear',
      subtitle: 'Facing stage screen',
      position: [0, Math.max(5.2, overviewCamY - 0.6), backZ - 0.7],
      target: [0, 1.55, STAGE_CENTER_Z + 1.5]
    },
    {
      id: 'left',
      label: 'Left',
      subtitle: 'Left side elevation',
      position: [-insideSideX, 5.2, centerZ],
      target: centerTarget
    },
    {
      id: 'right',
      label: 'Right',
      subtitle: 'Right side elevation',
      position: [insideSideX, 5.2, centerZ],
      target: centerTarget
    },
    {
      id: 'top',
      label: 'Top View',
      subtitle: 'Overhead hall plan',
      position: [0, 14.5, seatsCenterZ],
      target: [0, 0.5, seatsCenterZ]
    },
    {
      id: 'vip',
      label: 'VIP Front',
      subtitle: 'Front orchestra rows',
      position: [0, 3.8, STAGE_CENTER_Z + 0.8],
      target: [0, 0.6, arcOriginZ + baseRadius + 0.8]
    },
    {
      id: 'gold',
      label: 'Gold Center',
      subtitle: 'Mid-hall acoustics',
      position: [0, Math.max(4.6, maxRowElevation + 2.8), STAGE_CENTER_Z + 1.6],
      target: [0, 0.9, midZ + 1.5]
    },
    {
      id: 'standard',
      label: 'Standard Rear',
      subtitle: 'Elevated panoramic tier',
      position: [0, Math.max(5.4, maxRowElevation + 3.8), STAGE_CENTER_Z + 2.4],
      target: [0, Math.max(0.95, maxRowElevation * 0.85), arcOriginZ + lastRowRadius]
    }
  ];

  return {
    nodes,
    risers,
    rowCount,
    stageZ: STAGE_CENTER_Z,
    hall,
    tierCounts,
    wingCounts,
    cameraPresets,
    aisles
  };
}

export interface TheaterRowGroup {
  rowIndex: number;
  rowLabel: string;
  tier: SeatTier;
  left: SeatLayoutNode[];
  center: SeatLayoutNode[];
  right: SeatLayoutNode[];
}

export function groupLayoutRowsByTier(
  nodes: SeatLayoutNode[]
): { tier: SeatTier; rows: TheaterRowGroup[] }[] {
  const rowMap = new Map<number, TheaterRowGroup>();

  for (const node of nodes) {
    let group = rowMap.get(node.rowIndex);
    if (!group) {
      group = {
        rowIndex: node.rowIndex,
        rowLabel: node.rowLabel,
        tier: node.tier,
        left: [],
        center: [],
        right: []
      };
      rowMap.set(node.rowIndex, group);
    }
    group[node.wing].push(node);
  }

  const sortedRows = Array.from(rowMap.values()).sort((a, b) => a.rowIndex - b.rowIndex);
  for (const row of sortedRows) {
    row.left.sort((a, b) => a.colIndex - b.colIndex);
    row.center.sort((a, b) => a.colIndex - b.colIndex);
    row.right.sort((a, b) => a.colIndex - b.colIndex);
  }

  const sections: { tier: SeatTier; rows: TheaterRowGroup[] }[] = [];
  for (const tier of ['VIP', 'Gold', 'Standard'] as SeatTier[]) {
    const matching = sortedRows.filter((r) => r.tier === tier);
    if (matching.length > 0) {
      sections.push({ tier, rows: matching });
    }
  }
  return sections;
}

export function findAdjacentSeatNode(
  nodes: SeatLayoutNode[],
  currentSeatId: number | null,
  direction: 'left' | 'right' | 'up' | 'down'
): SeatLayoutNode | null {
  if (nodes.length === 0) return null;
  if (currentSeatId === null) {
    return nodes.find((n) => n.seat.status === 'AVAILABLE') ?? nodes[0];
  }
  const current = nodes.find((n) => n.seat.id === currentSeatId);
  if (!current) return nodes[0];

  if (direction === 'left' || direction === 'right') {
    const sameRow = nodes
      .filter((n) => n.rowIndex === current.rowIndex)
      .sort((a, b) => a.position[0] - b.position[0]);
    const idx = sameRow.findIndex((n) => n.seat.id === current.seat.id);
    if (idx === -1) return current;
    const nextIdx = direction === 'right' ? idx + 1 : idx - 1;
    if (nextIdx >= 0 && nextIdx < sameRow.length) return sameRow[nextIdx];
    return current;
  }

  const targetRowIdx = direction === 'up' ? current.rowIndex - 1 : current.rowIndex + 1;
  const targetRow = nodes.filter((n) => n.rowIndex === targetRowIdx);
  if (targetRow.length === 0) return current;

  let closest = targetRow[0];
  let bestDist = Math.abs(closest.position[0] - current.position[0]);
  for (const candidate of targetRow) {
    const dist = Math.abs(candidate.position[0] - current.position[0]);
    if (dist < bestDist) {
      bestDist = dist;
      closest = candidate;
    }
  }
  return closest;
}
