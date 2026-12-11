import React from 'react';
import type { EventItem, EventSeatItem } from '../types';

export type VenueLayoutType = 'stadium' | 'theatre' | 'cinema';

export interface VenueSection {
  id: string;
  name: string;
  subtitle: string;
  seats: EventSeatItem[];
}

export function detectVenueLayout(event: EventItem): VenueLayoutType {
  const text = `${event.venue} ${event.name} ${event.category}`.toLowerCase();
  if (
    event.category.toLowerCase() === 'sports' ||
    /stadium|arena|bowl|field|warehouse|festival/.test(text)
  ) {
    return 'stadium';
  }
  if (
    /cinema|screen|imax|room|studio/.test(text)
  ) {
    return 'cinema';
  }
  return 'theatre';
}

export function partitionSeatsIntoSections(
  seats: EventSeatItem[],
  layout: VenueLayoutType
): VenueSection[] {
  if (seats.length === 0) return [];

  if (layout === 'stadium') {
    const definitions = [
      { id: 'floor', name: 'Floor / Front Stage', subtitle: 'Closest to stage' },
      { id: 'lower-west', name: 'Lower Bowl West', subtitle: 'Sections 1L–1P' },
      { id: 'lower-east', name: 'Lower Bowl East', subtitle: 'Sections 1A–1E' },
      { id: 'upper-tier', name: 'Upper Tier Panoramic', subtitle: 'Sections 2A–3P' }
    ];
    return sliceSeats(seats, definitions);
  }

  if (layout === 'theatre') {
    const definitions = [
      { id: 'main-floor', name: 'Main Floor', subtitle: 'Center Orchestra' },
      { id: 'mezzanine-left', name: 'Mezzanine Left', subtitle: 'Boxes L1–L6' },
      { id: 'mezzanine-right', name: 'Mezzanine Right', subtitle: 'Boxes R1–R6' },
      { id: 'balcony', name: 'Grand Balcony', subtitle: 'Elevated Panoramic' }
    ];
    return sliceSeats(seats, definitions);
  }

  return [
    {
      id: 'all-room',
      name: 'Main Auditorium',
      subtitle: 'All rows & center aisle',
      seats
    }
  ];
}

function sliceSeats(
  seats: EventSeatItem[],
  definitions: { id: string; name: string; subtitle: string }[]
): VenueSection[] {
  const count = definitions.length;
  const chunkSize = Math.max(1, Math.ceil(seats.length / count));
  return definitions
    .map((def, idx) => ({
      ...def,
      seats: seats.slice(idx * chunkSize, (idx + 1) * chunkSize)
    }))
    .filter((sec) => sec.seats.length > 0);
}

interface VenueMapSvgProps {
  layout: VenueLayoutType;
  sections: VenueSection[];
  activeSectionId: string;
  selectedSeatIds: number[];
  onSelectSection: (sectionId: string) => void;
}

export const VenueMapSvg: React.FC<VenueMapSvgProps> = ({
  layout,
  sections,
  activeSectionId,
  selectedSeatIds,
  onSelectSection
}) => {
  const getSectionStats = (id: string) => {
    const sec = sections.find((s) => s.id === id);
    if (!sec) return { avail: 0, total: 0, hasSelected: false };
    const avail = sec.seats.filter((s) => s.status === 'AVAILABLE').length;
    const hasSelected = sec.seats.some((s) => selectedSeatIds.includes(s.id));
    return { avail, total: sec.seats.length, hasSelected };
  };

  const getFill = (id: string) => {
    const { avail, hasSelected } = getSectionStats(id);
    if (activeSectionId === id) return '#7B1E2B'; // Maroon active
    if (hasSelected) return '#A62B3C';
    if (avail === 0) return '#D6D3D1'; // Sold out stone
    return '#86EFAC'; // Crisp available green
  };

  const getStroke = (id: string) => {
    if (activeSectionId === id) return '#D4AF37'; // Polished gold border
    return '#FFFFFF';
  };

  const getTextColor = (id: string) => {
    const { avail, hasSelected } = getSectionStats(id);
    if (activeSectionId === id || hasSelected) return '#FFFFFF';
    if (avail === 0) return '#57534E';
    return '#14532D';
  };

  if (layout === 'stadium') {
    return (
      <svg
        viewBox="0 0 420 320"
        className="mx-auto h-auto w-full max-w-md select-none"
        role="img"
        aria-label="Interactive Stadium Venue Map"
      >
        {/* Outer Stadium Ring */}
        <ellipse
          cx="210"
          cy="165"
          rx="195"
          ry="142"
          fill="#FAF7F2"
          stroke="#D4AF37"
          strokeWidth="2"
        />

        {/* Upper Tier Ring */}
        <path
          d="M 45 140 A 168 122 0 1 0 375 140 L 338 148 A 130 92 0 1 1 82 148 Z"
          fill={getFill('upper-tier')}
          stroke={getStroke('upper-tier')}
          strokeWidth="3"
          className="cursor-pointer transition hover:opacity-90"
          onClick={() => onSelectSection('upper-tier')}
        />
        <text
          x="210"
          y="272"
          textAnchor="middle"
          fontSize="11"
          fontWeight="700"
          fill={getTextColor('upper-tier')}
          className="pointer-events-none"
        >
          UPPER TIER ({getSectionStats('upper-tier').avail} avail)
        </text>

        {/* Lower Bowl West */}
        <path
          d="M 82 145 A 130 92 0 0 0 198 250 L 198 216 A 94 64 0 0 1 116 148 Z"
          fill={getFill('lower-west')}
          stroke={getStroke('lower-west')}
          strokeWidth="3"
          className="cursor-pointer transition hover:opacity-90"
          onClick={() => onSelectSection('lower-west')}
        />
        <text
          x="128"
          y="206"
          textAnchor="middle"
          fontSize="10"
          fontWeight="700"
          fill={getTextColor('lower-west')}
          className="pointer-events-none"
        >
          WEST ({getSectionStats('lower-west').avail})
        </text>

        {/* Lower Bowl East */}
        <path
          d="M 338 145 A 130 92 0 0 1 222 250 L 222 216 A 94 64 0 0 0 304 148 Z"
          fill={getFill('lower-east')}
          stroke={getStroke('lower-east')}
          strokeWidth="3"
          className="cursor-pointer transition hover:opacity-90"
          onClick={() => onSelectSection('lower-east')}
        />
        <text
          x="292"
          y="206"
          textAnchor="middle"
          fontSize="10"
          fontWeight="700"
          fill={getTextColor('lower-east')}
          className="pointer-events-none"
        >
          EAST ({getSectionStats('lower-east').avail})
        </text>

        {/* Floor / Front Pit */}
        <ellipse
          cx="210"
          cy="155"
          rx="86"
          ry="56"
          fill={getFill('floor')}
          stroke={getStroke('floor')}
          strokeWidth="3"
          className="cursor-pointer transition hover:opacity-90"
          onClick={() => onSelectSection('floor')}
        />
        <text
          x="210"
          y="164"
          textAnchor="middle"
          fontSize="11"
          fontWeight="800"
          fill={getTextColor('floor')}
          className="pointer-events-none"
        >
          FLOOR ({getSectionStats('floor').avail})
        </text>

        {/* Stage + Catwalk */}
        <rect
          x="138"
          y="42"
          width="144"
          height="36"
          rx="8"
          fill="#4A0E17"
          stroke="#D4AF37"
          strokeWidth="2"
        />
        <rect x="202" y="78" width="16" height="32" fill="#4A0E17" />
        <circle cx="210" cy="116" r="12" fill="#4A0E17" stroke="#D4AF37" strokeWidth="2" />
        <text
          x="210"
          y="64"
          textAnchor="middle"
          fontSize="12"
          fontWeight="800"
          fill="#F3D88C"
          letterSpacing="2"
        >
          STAGE
        </text>
      </svg>
    );
  }

  // Theatre / Concert Hall Tiered Map (inspired by Image 3)
  return (
    <svg
      viewBox="0 0 400 320"
      className="mx-auto h-auto w-full max-w-md select-none"
      role="img"
      aria-label="Interactive Auditorium Venue Map"
    >
      {/* Outer Hall Frame */}
      <path
        d="M 75 45 Q 200 18 325 45 L 365 205 Q 200 315 35 205 Z"
        fill="#FAF7F2"
        stroke="#D4AF37"
        strokeWidth="2"
      />

      {/* Stage */}
      <rect
        x="115"
        y="46"
        width="170"
        height="34"
        rx="8"
        fill="#4A0E17"
        stroke="#D4AF37"
        strokeWidth="2"
      />
      <text
        x="200"
        y="67"
        textAnchor="middle"
        fontSize="12"
        fontWeight="800"
        fill="#F3D88C"
        letterSpacing="2"
      >
        STAGE
      </text>

      {/* Main Floor */}
      <path
        d="M 135 92 L 265 92 L 282 178 Q 200 198 118 178 Z"
        fill={getFill('main-floor')}
        stroke={getStroke('main-floor')}
        strokeWidth="2.5"
        className="cursor-pointer transition hover:opacity-90"
        onClick={() => onSelectSection('main-floor')}
      />
      <text
        x="200"
        y="138"
        textAnchor="middle"
        fontSize="11"
        fontWeight="800"
        fill={getTextColor('main-floor')}
        className="pointer-events-none"
      >
        MAIN FLOOR
      </text>
      <text
        x="200"
        y="154"
        textAnchor="middle"
        fontSize="10"
        fontWeight="600"
        fill={getTextColor('main-floor')}
        className="pointer-events-none"
      >
        {getSectionStats('main-floor').avail} seats
      </text>

      {/* Mezzanine Left */}
      <path
        d="M 76 92 L 124 94 L 108 184 L 58 170 Z"
        fill={getFill('mezzanine-left')}
        stroke={getStroke('mezzanine-left')}
        strokeWidth="2.5"
        className="cursor-pointer transition hover:opacity-90"
        onClick={() => onSelectSection('mezzanine-left')}
      />
      <text
        x="91"
        y="142"
        textAnchor="middle"
        fontSize="9"
        fontWeight="800"
        fill={getTextColor('mezzanine-left')}
        className="pointer-events-none"
      >
        MEZZ L
      </text>

      {/* Mezzanine Right */}
      <path
        d="M 276 94 L 324 92 L 342 170 L 292 184 Z"
        fill={getFill('mezzanine-right')}
        stroke={getStroke('mezzanine-right')}
        strokeWidth="2.5"
        className="cursor-pointer transition hover:opacity-90"
        onClick={() => onSelectSection('mezzanine-right')}
      />
      <text
        x="309"
        y="142"
        textAnchor="middle"
        fontSize="9"
        fontWeight="800"
        fill={getTextColor('mezzanine-right')}
        className="pointer-events-none"
      >
        MEZZ R
      </text>

      {/* Balcony */}
      <path
        d="M 102 198 Q 200 220 298 198 L 322 252 Q 200 292 78 252 Z"
        fill={getFill('balcony')}
        stroke={getStroke('balcony')}
        strokeWidth="2.5"
        className="cursor-pointer transition hover:opacity-90"
        onClick={() => onSelectSection('balcony')}
      />
      <text
        x="200"
        y="242"
        textAnchor="middle"
        fontSize="11"
        fontWeight="800"
        fill={getTextColor('balcony')}
        className="pointer-events-none"
      >
        BALCONY ({getSectionStats('balcony').avail} seats)
      </text>
    </svg>
  );
};

