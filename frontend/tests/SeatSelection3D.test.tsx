import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuthProvider } from '../src/context/AuthContext';
import { SeatSelectionModal } from '../src/components/SeatSelectionModal';
import {
  buildAuditoriumLayout,
  NO_RAYCAST
} from '../src/components/auditorium/seatLayout3D';
import { api } from '../src/services/api';
import type { EventItem, EventSeatItem } from '../src/types';

// Mock the WebGL Canvas wrapper so jsdom tests exercise real 3D mode selection,
// category pricing, and validation without requiring a GPU driver.
vi.mock('../src/components/auditorium/Auditorium3D', async () => {
  const actual = await vi.importActual<
    typeof import('../src/components/auditorium/Auditorium3D')
  >('../src/components/auditorium/Auditorium3D');
  return {
    ...actual,
    Auditorium3D: ({
      layout,
      selectedIds,
      onToggleSeat,
      onSelectPreset
    }: {
      layout: ReturnType<typeof buildAuditoriumLayout>;
      selectedIds: number[];
      onToggleSeat: (seat: EventSeatItem) => void;
      onSelectPreset: (id: string) => void;
    }) => (
      <div data-testid="mock-auditorium-3d">
        <button type="button" onClick={() => onSelectPreset('vip')}>
          Camera VIP
        </button>
        {layout.nodes.map((node) => (
          <button
            key={node.seat.id}
            type="button"
            data-seat-id={node.seat.id}
            data-selected={selectedIds.includes(node.seat.id)}
            onClick={() => onToggleSeat(node.seat)}
          >
            3D-{node.seat.seatLabel}
          </button>
        ))}
      </div>
    )
  };
});

const SAMPLE_EVENT: EventItem = {
  id: 1,
  eventCode: 'THT-2026-01',
  name: 'Midnight Resonance Symphony',
  venue: 'Grand Philharmonic Hall',
  category: 'theatre',
  dateTime: '2027-01-15T19:00:00.000Z',
  ticketPrice: 89,
  seatsAvailable: 27,
  totalSeats: 30,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z'
};

function makeSeats(): EventSeatItem[] {
  const rows = ['A', 'B', 'C'];
  const seats: EventSeatItem[] = [];
  let id = 101;
  for (const row of rows) {
    for (let col = 1; col <= 10; col += 1) {
      const seatLabel = `${row}${col}`;
      let status: EventSeatItem['status'] = 'AVAILABLE';
      let heldByCurrentUser = false;
      if (seatLabel === 'B1') status = 'BOOKED';
      if (seatLabel === 'B2') status = 'HELD';
      if (seatLabel === 'B3') {
        status = 'HELD';
        heldByCurrentUser = true;
      }
      seats.push({
        id: id++,
        eventId: 1,
        seatLabel,
        status,
        bookingId: status === 'AVAILABLE' ? null : 99,
        holdExpiresAt: status === 'HELD' ? '2027-01-15T18:00:00.000Z' : null,
        heldByCurrentUser
      });
    }
  }
  return seats;
}

function withMockWebGL(fn: () => Promise<void> | void) {
  return async () => {
    const origWebGL = (window as unknown as { WebGLRenderingContext?: unknown })
      .WebGLRenderingContext;
    (window as unknown as { WebGLRenderingContext?: unknown }).WebGLRenderingContext =
      function MockWebGL() {};
    const getCtxSpy = vi
      .spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue({} as unknown as RenderingContext);

    try {
      await fn();
    } finally {
      getCtxSpy.mockRestore();
      (window as unknown as { WebGLRenderingContext?: unknown }).WebGLRenderingContext =
        origWebGL;
    }
  };
}

function renderSeatModal(overrides?: {
  event?: EventItem;
  initialSelectedSeatIds?: number[];
  onProceedToCheckout?: ReturnType<typeof vi.fn>;
  onNotify?: ReturnType<typeof vi.fn>;
  onClose?: ReturnType<typeof vi.fn>;
}) {
  localStorage.setItem('eventpulse_token', 'test-jwt');
  localStorage.setItem(
    'eventpulse_user',
    JSON.stringify({
      id: 7,
      name: 'Alex Morgan',
      email: 'user@eventtb.com',
      role: 'user',
      createdAt: '2026-01-01T00:00:00.000Z'
    })
  );

  const onProceedToCheckout = overrides?.onProceedToCheckout ?? vi.fn();
  const onNotify = overrides?.onNotify ?? vi.fn();
  const onClose = overrides?.onClose ?? vi.fn();

  render(
    <AuthProvider>
      <SeatSelectionModal
        event={overrides?.event ?? SAMPLE_EVENT}
        initialSelectedSeatIds={overrides?.initialSelectedSeatIds}
        onClose={onClose}
        onProceedToCheckout={onProceedToCheckout}
        onNotify={onNotify}
      />
    </AuthProvider>
  );

  return { onProceedToCheckout, onNotify, onClose };
}

describe('3D Concert Hall & Cinema-Style 2D Seat Selection', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('maps backend seats into original curved VIP, Gold, and Standard sections with risers, aisles, hall bounds, and 9 camera presets', () => {
    const seats = makeSeats();
    const layout = buildAuditoriumLayout(seats, SAMPLE_EVENT);

    expect(layout.nodes).toHaveLength(30);
    expect(layout.rowCount).toBe(3);
    expect(layout.risers).toHaveLength(3);
    expect(layout.aisles).toHaveLength(2);
    expect(layout.aisles[0].steps).toHaveLength(3);
    expect(layout.hall.backHalfWidth).toBeGreaterThan(layout.hall.frontHalfWidth);
    expect(layout.cameraPresets.map((p) => p.label)).toEqual([
      'Full Auditorium',
      'Front',
      'Rear',
      'Left',
      'Right',
      'Top View',
      'VIP Front',
      'Gold Center',
      'Standard Rear'
    ]);

    const overview = layout.cameraPresets.find((p) => p.id === 'overview')!;
    const front = layout.cameraPresets.find((p) => p.id === 'front')!;
    const rear = layout.cameraPresets.find((p) => p.id === 'rear')!;
    const left = layout.cameraPresets.find((p) => p.id === 'left')!;
    const right = layout.cameraPresets.find((p) => p.id === 'right')!;
    const top = layout.cameraPresets.find((p) => p.id === 'top')!;

    expect(overview.position[2]).toBeLessThan(overview.target[2]);
    expect(front.position[2]).toBeLessThan(front.target[2]);
    expect(rear.position[2]).toBeGreaterThan(rear.target[2]);
    expect(left.position[0]).toBeLessThan(0);
    expect(right.position[0]).toBeGreaterThan(0);
    expect(top.position[1]).toBeGreaterThan(12);
    expect(rear.position[2]).toBeLessThan(layout.hall.backZ);
    expect(front.position[2]).toBeGreaterThan(layout.hall.stageZ - 2.45);
    expect(layout.tierCounts.VIP.total).toBe(10);
    expect(layout.tierCounts.Gold.total).toBe(10);
    expect(layout.tierCounts.Gold.available).toBe(7);
    expect(layout.tierCounts.Standard.total).toBe(10);

    const wings = new Set(layout.nodes.map((n) => n.wing));
    expect(wings).toEqual(new Set(['left', 'center', 'right']));
    expect(layout.nodes.some((n) => n.isAccessible)).toBe(true);
    expect(NO_RAYCAST()).toBeUndefined();
  });

  it(
    'selects and deselects available 3D seats and rejects booked or held seats',
    withMockWebGL(async () => {
      const seats = makeSeats();
      vi.spyOn(api, 'getEventSeats').mockResolvedValue({ seats });
      const { onNotify } = renderSeatModal();

      await screen.findByTestId('mock-auditorium-3d');

      const btnA1 = screen.getByRole('button', { name: '3D-A1' });
      const btnB1Booked = screen.getByRole('button', { name: '3D-B1' });
      const btnB2HeldOther = screen.getByRole('button', { name: '3D-B2' });
      const btnB3HeldMe = screen.getByRole('button', { name: '3D-B3' });

      fireEvent.click(btnA1);
      expect(btnA1).toHaveAttribute('data-selected', 'true');
      expect(screen.getByTestId('selected-seat-labels')).toHaveTextContent('A1');
      expect(screen.getByTestId('checkout-total-amount')).toHaveTextContent('$89.00');

      fireEvent.click(btnA1);
      expect(btnA1).toHaveAttribute('data-selected', 'false');
      expect(screen.getByTestId('checkout-total-amount')).toHaveTextContent('$0.00');

      fireEvent.click(btnB1Booked);
      expect(btnB1Booked).toHaveAttribute('data-selected', 'false');
      expect(onNotify).toHaveBeenCalledWith('error', 'Seat B1 is already booked.');

      fireEvent.click(btnB2HeldOther);
      expect(btnB2HeldOther).toHaveAttribute('data-selected', 'false');
      expect(onNotify).toHaveBeenCalledWith(
        'error',
        'Seat B2 is currently held by another customer.'
      );

      fireEvent.click(btnB3HeldMe);
      expect(btnB3HeldMe).toHaveAttribute('data-selected', 'false');
    })
  );

  it(
    'calculates live subtotal, category breakdown, and total across multiple 3D seats',
    withMockWebGL(async () => {
      const seats = makeSeats();
      vi.spyOn(api, 'getEventSeats').mockResolvedValue({ seats });
      renderSeatModal();

      await screen.findByTestId('mock-auditorium-3d');

      fireEvent.click(screen.getByRole('button', { name: '3D-A1' }));
      fireEvent.click(screen.getByRole('button', { name: '3D-B4' }));
      fireEvent.click(screen.getByRole('button', { name: '3D-C1' }));

      expect(screen.getByText('3 Tickets Selected')).toBeInTheDocument();
      expect(screen.getByTestId('selected-seat-labels')).toHaveTextContent('A1, B4, C1');
      expect(screen.getByTestId('checkout-subtotal')).toHaveTextContent('$267.00');
      expect(screen.getByTestId('checkout-total-amount')).toHaveTextContent('$267.00');

      const breakdown = screen.getByTestId('category-breakdown');
      expect(breakdown).toHaveTextContent('VIP: 1 × $89.00');
      expect(breakdown).toHaveTextContent('Gold: 1 × $89.00');
      expect(breakdown).toHaveTextContent('Standard: 1 × $89.00');

      fireEvent.click(screen.getByRole('button', { name: 'Remove seat B4' }));
      expect(screen.getByText('2 Tickets Selected')).toBeInTheDocument();
      expect(screen.getByTestId('checkout-total-amount')).toHaveTextContent('$178.00');
    })
  );

  it(
    'submits actual selected database seat IDs to holdSeats after revalidating availability',
    withMockWebGL(async () => {
      const seats = makeSeats();
      const getSeatsSpy = vi
        .spyOn(api, 'getEventSeats')
        .mockResolvedValue({ seats });

      const mockHoldResponse = {
        booking: {
          id: 42,
          userId: 7,
          eventId: 1,
          tickets: 2,
          totalPrice: 178,
          bookedAt: '2026-12-12T05:00:00.000Z',
          status: 'pending_payment' as const,
          event: SAMPLE_EVENT
        },
        event: SAMPLE_EVENT,
        seats: [seats[0], seats[13]],
        holdExpiresAt: '2027-01-15T18:05:00.000Z'
      };
      const holdSpy = vi
        .spyOn(api, 'holdSeats')
        .mockResolvedValueOnce(mockHoldResponse);

      const { onProceedToCheckout } = renderSeatModal();

      await screen.findByTestId('mock-auditorium-3d');
      fireEvent.click(screen.getByRole('button', { name: '3D-A1' }));
      fireEvent.click(screen.getByRole('button', { name: '3D-B4' }));
      fireEvent.click(screen.getByRole('button', { name: /Continue to Payment/i }));

      await waitFor(() => {
        expect(getSeatsSpy).toHaveBeenCalledTimes(2);
        expect(holdSpy).toHaveBeenCalledWith('test-jwt', 1, [101, 114]);
        expect(onProceedToCheckout).toHaveBeenCalledWith(mockHoldResponse);
      });
    })
  );

  it(
    'handles backend booking conflicts on holdSeats by notifying and refreshing seat availability',
    withMockWebGL(async () => {
      const initialSeats = makeSeats();
      const updatedSeats = makeSeats().map((s) =>
        s.seatLabel === 'A1' ? { ...s, status: 'HELD' as const } : s
      );

      const getSeatsSpy = vi
        .spyOn(api, 'getEventSeats')
        .mockResolvedValueOnce({ seats: initialSeats })
        .mockResolvedValueOnce({ seats: initialSeats })
        .mockResolvedValueOnce({ seats: updatedSeats });

      const holdSeatsSpy = vi
        .spyOn(api, 'holdSeats')
        .mockRejectedValueOnce(new Error('Seat(s) A1 are no longer available'));

      const { onNotify, onProceedToCheckout } = renderSeatModal();

      await screen.findByTestId('mock-auditorium-3d');
      fireEvent.click(screen.getByRole('button', { name: '3D-A1' }));
      fireEvent.click(screen.getByRole('button', { name: /Continue to Payment/i }));

      await waitFor(() => {
        expect(holdSeatsSpy).toHaveBeenCalledWith('test-jwt', 1, [101]);
      });

      await waitFor(() => {
        expect(onNotify).toHaveBeenCalledWith(
          'error',
          'Seat(s) A1 are no longer available'
        );
        expect(getSeatsSpy).toHaveBeenCalledTimes(3);
      });

      expect(onProceedToCheckout).not.toHaveBeenCalled();
    })
  );

  it('renders cinema-style 2D seating layout with SCREEN arc, blocks, and disabled unavailable seats when WebGL is unavailable', async () => {
    const seats = makeSeats();
    vi.spyOn(api, 'getEventSeats').mockResolvedValue({ seats });

    renderSeatModal();

    const seatA1 = await screen.findByRole('button', { name: /^Seat A1,/i });
    expect(screen.getByText('SCREEN')).toBeInTheDocument();
    expect(screen.getByText('PREMIUM · VIP')).toBeInTheDocument();
    expect(screen.getByText('GOLD')).toBeInTheDocument();
    expect(screen.getByText('REGULAR · STANDARD')).toBeInTheDocument();
    expect(screen.getByText('LEFT BLOCK')).toBeInTheDocument();
    expect(screen.getByText('CENTER BLOCK')).toBeInTheDocument();
    expect(screen.getByText('RIGHT BLOCK')).toBeInTheDocument();

    expect(seatA1).toHaveAttribute('data-seat-id', '101');
    expect(seatA1).toHaveAttribute('data-seat-tier', 'VIP');

    fireEvent.click(seatA1);
    expect(screen.getByTestId('checkout-total-amount')).toHaveTextContent('$89.00');

    expect(screen.getByRole('button', { name: /^Seat B1,/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Seat B2,/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /^Seat B3,/i })).toBeDisabled();
  });

  it(
    'opens directly in 3D-only mode for theatre events when WebGL is available and supports Keyboard Picker sync',
    withMockWebGL(async () => {
      const seats = makeSeats();
      vi.spyOn(api, 'getEventSeats').mockResolvedValue({ seats });

      renderSeatModal();

      await screen.findByTestId('mock-auditorium-3d');
      expect(screen.queryByRole('button', { name: /2D Seating Map/i })).toBeNull();

      const btn3DA1 = screen.getByRole('button', { name: '3D-A1' });
      fireEvent.click(btn3DA1);
      expect(btn3DA1).toHaveAttribute('data-selected', 'true');
      expect(screen.getByTestId('checkout-total-amount')).toHaveTextContent('$89.00');

      fireEvent.click(screen.getByRole('button', { name: /Keyboard Picker/i }));
      const pickerRegion = await screen.findByLabelText(/Keyboard accessible seat selector/i);
      expect(screen.queryByTestId('mock-auditorium-3d')).toBeNull();
      const rowB = pickerRegion.querySelector('[data-picker-row="B"]');
      expect(rowB).not.toBeNull();
      expect(rowB?.querySelector('[data-picker-aisle="left"]')).not.toBeNull();
      expect(rowB?.querySelector('[data-picker-aisle="right"]')).not.toBeNull();
      expect(screen.getByRole('button', { name: /Seat B1,/i })).toHaveAttribute('data-picker-wing', 'left');
      expect(screen.getByRole('button', { name: /Seat B4,/i })).toHaveAttribute('data-picker-wing', 'center');
      expect(screen.getByRole('button', { name: /Seat B9,/i })).toHaveAttribute('data-picker-wing', 'right');

      const pickerB4 = screen.getByRole('button', { name: /Seat B4,/i });
      fireEvent.click(pickerB4);
      expect(screen.getByText('2 Tickets Selected')).toBeInTheDocument();
      expect(screen.getByTestId('checkout-total-amount')).toHaveTextContent('$178.00');

      fireEvent.click(screen.getByRole('button', { name: /3D View/i }));
      expect(await screen.findByTestId('mock-auditorium-3d')).toBeInTheDocument();
      expect(screen.getByText('2 Tickets Selected')).toBeInTheDocument();
    })
  );

  it(
    'restores previously selected seats when returning from a cancelled checkout hold',
    withMockWebGL(async () => {
      const seats = makeSeats();
      vi.spyOn(api, 'getEventSeats').mockResolvedValue({ seats });

      renderSeatModal({ initialSelectedSeatIds: [101, 114] });

      await screen.findByTestId('mock-auditorium-3d');
      expect(screen.getByText('2 Tickets Selected')).toBeInTheDocument();
      expect(screen.getByTestId('checkout-total-amount')).toHaveTextContent('$178.00');
    })
  );

  it('shows open-stage VIP, Gold, and Standard ticket quantity selectors (no chairs) for hall, concert, and conference events', async () => {
    const seats = makeSeats();
    vi.spyOn(api, 'getEventSeats').mockResolvedValue({ seats });

    const concertEvent: EventItem = {
      ...SAMPLE_EVENT,
      eventCode: 'CON-2026-09',
      category: 'concert'
    };

    renderSeatModal({ event: concertEvent });

    expect(await screen.findByText('MAIN STAGE')).toBeInTheDocument();
    expect(screen.queryByTestId('mock-auditorium-3d')).toBeNull();
    expect(screen.queryByText('SCREEN')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Increase VIP tickets/i }));
    fireEvent.click(screen.getByRole('button', { name: /Increase VIP tickets/i }));
    fireEvent.click(screen.getByRole('button', { name: /Increase Gold tickets/i }));

    expect(screen.getByTestId('tier-count-vip')).toHaveTextContent('2');
    expect(screen.getByTestId('tier-count-gold')).toHaveTextContent('1');
    expect(screen.getByTestId('tier-count-standard')).toHaveTextContent('0');
    expect(screen.getByText('3 Tickets Selected')).toBeInTheDocument();
    expect(screen.getByTestId('checkout-total-amount')).toHaveTextContent('$267.00');
  });

  it('maps custom event sectionSeats tiers (VIP, Gold, Standard) accurately into 3D and 2D layouts', async () => {
    const customSeats: EventSeatItem[] = [
      { id: 1, eventId: 1, seatLabel: 'A1', tier: 'VIP', status: 'AVAILABLE', bookingId: null, holdExpiresAt: null },
      { id: 2, eventId: 1, seatLabel: 'A2', tier: 'VIP', status: 'AVAILABLE', bookingId: null, holdExpiresAt: null },
      { id: 3, eventId: 1, seatLabel: 'B1', tier: 'Gold', status: 'AVAILABLE', bookingId: null, holdExpiresAt: null },
      { id: 4, eventId: 1, seatLabel: 'B2', tier: 'Gold', status: 'AVAILABLE', bookingId: null, holdExpiresAt: null },
      { id: 5, eventId: 1, seatLabel: 'B3', tier: 'Gold', status: 'AVAILABLE', bookingId: null, holdExpiresAt: null },
      { id: 6, eventId: 1, seatLabel: 'C1', tier: 'Standard', status: 'AVAILABLE', bookingId: null, holdExpiresAt: null }
    ];

    const layout = buildAuditoriumLayout(customSeats, SAMPLE_EVENT);
    expect(layout.tierCounts.VIP.total).toBe(2);
    expect(layout.tierCounts.Gold.total).toBe(3);
    expect(layout.tierCounts.Standard.total).toBe(1);

    vi.spyOn(api, 'getEventSeats').mockResolvedValue({ seats: customSeats });
    renderSeatModal();

    const seatC1 = await screen.findByRole('button', { name: /^Seat C1,/i });
    expect(seatC1).toHaveAttribute('data-seat-tier', 'Standard');
    expect(screen.getByRole('button', { name: /^Seat B1,/i })).toHaveAttribute(
      'data-seat-tier',
      'Gold'
    );
    expect(screen.getByRole('button', { name: /^Seat A1,/i })).toHaveAttribute(
      'data-seat-tier',
      'VIP'
    );
  });
});
