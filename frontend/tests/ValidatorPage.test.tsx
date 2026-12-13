import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AuthProvider } from '../src/context/AuthContext';
import { ValidatorPage } from '../src/pages/ValidatorPage';
import { api } from '../src/services/api';

const mockJsQr = vi.fn();

vi.mock('jsqr', () => ({
  default: (...args: unknown[]) => mockJsQr(...args)
}));

function renderValidator() {
  localStorage.setItem('eventpulse_token', 'validator-jwt');
  localStorage.setItem(
    'eventpulse_user',
    JSON.stringify({
      id: 9,
      name: 'Gate Operator North',
      email: 'validator@eventtb.com',
      role: 'validator',
      createdAt: '2026-01-01T00:00:00.000Z'
    })
  );

  const onExit = vi.fn();
  const utils = render(
    <AuthProvider>
      <ValidatorPage onExit={onExit} />
    </AuthProvider>
  );

  return { ...utils, onExit };
}

describe('Gate Ticket Validator — Camera-Only QR Scanner', () => {
  const stopTrack = vi.fn();
  const getUserMediaMock = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
    mockJsQr.mockReset();
    stopTrack.mockReset();
    getUserMediaMock.mockReset();

    Object.defineProperty(HTMLVideoElement.prototype, 'readyState', {
      configurable: true,
      get: () => 4
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
      configurable: true,
      get: () => 640
    });
    Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', {
      configurable: true,
      get: () => 480
    });
    HTMLVideoElement.prototype.play = vi.fn().mockResolvedValue(undefined);
    HTMLCanvasElement.prototype.getContext = vi.fn().mockReturnValue({
      drawImage: vi.fn(),
      getImageData: vi.fn().mockReturnValue({
        data: new Uint8ClampedArray(640 * 480 * 4),
        width: 640,
        height: 480
      })
    }) as unknown as typeof HTMLCanvasElement.prototype.getContext;

    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: getUserMediaMock
      }
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('opens directly into rear camera scanning mode with no manual ticket input or search', async () => {
    getUserMediaMock.mockResolvedValue({
      getTracks: () => [{ stop: stopTrack }]
    });

    const { unmount } = renderValidator();

    expect(screen.getByText('Gate Ticket Validator')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.queryByPlaceholderText(/ticket/i)).toBeNull();

    await waitFor(() => {
      expect(getUserMediaMock).toHaveBeenCalledWith(
        expect.objectContaining({
          video: expect.objectContaining({
            facingMode: { exact: 'environment' }
          })
        })
      );
    });

    expect(await screen.findByText('Scan Ticket QR')).toBeInTheDocument();
    unmount();
    expect(stopTrack).toHaveBeenCalled();
  });

  it('falls back to ideal environment or rear device when exact constraint is unavailable on desktop', async () => {
    const overconstrained = new Error('Constraint not satisfied');
    overconstrained.name = 'OverconstrainedError';

    getUserMediaMock
      .mockRejectedValueOnce(overconstrained)
      .mockResolvedValueOnce({
        getTracks: () => [{ stop: stopTrack }]
      });

    renderValidator();

    await waitFor(() => {
      expect(getUserMediaMock).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          video: expect.objectContaining({ facingMode: { exact: 'environment' } })
        })
      );
      expect(getUserMediaMock).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          video: expect.objectContaining({ facingMode: { ideal: 'environment' } })
        })
      );
    });

    expect(await screen.findByText('Scan Ticket QR')).toBeInTheDocument();
  });

  it('shows camera permission error state cleanly when access is denied', async () => {
    const err = new Error('Permission denied');
    err.name = 'NotAllowedError';
    getUserMediaMock.mockRejectedValueOnce(err);

    renderValidator();

    expect(
      await screen.findByText(/Camera Permission Required/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry Camera/i })).toBeInTheDocument();
  });

  it('displays green VALID TICKET / ENTRY ALLOWED result, then ALREADY SCANNED and INVALID states cleanly', async () => {
    getUserMediaMock.mockResolvedValue({
      getTracks: () => [{ stop: stopTrack }]
    });

    const validateSpy = vi
      .spyOn(api, 'validateGateQr')
      .mockResolvedValueOnce({
        status: 'VALID',
        entryAllowed: true,
        ticketId: 'TKT-CON-A1-11AA',
        eventName: 'Midnight Resonance Symphony',
        seatLabel: 'A1',
        attendeeName: 'Attendee Maya',
        ticketCategory: 'VIP',
        verifiedAt: '2026-12-12T10:50:00.000Z',
        gateId: 'GATE-01'
      })
      .mockResolvedValueOnce({
        status: 'ALREADY_USED',
        entryAllowed: false,
        ticketId: 'TKT-CON-A1-11AA',
        eventName: 'Midnight Resonance Symphony',
        seatLabel: 'A1',
        previouslyVerifiedAt: '2026-12-12T10:50:00.000Z',
        previousGateId: 'GATE-01',
        verifiedByName: 'Gate Operator North',
        reason: 'Ticket was already scanned for entry'
      })
      .mockResolvedValueOnce({
        status: 'INVALID',
        entryAllowed: false,
        reason: 'Ticket has been cancelled'
      });

    renderValidator();
    await screen.findByText('Scan Ticket QR');

    // Simulate frame decoded -> VALID
    mockJsQr.mockReturnValueOnce({ data: 'ep1.tokenA.sig' });
    expect(await screen.findByText('VALID TICKET')).toBeInTheDocument();
    expect(screen.getByText('ENTRY ALLOWED')).toBeInTheDocument();
    expect(screen.getByText('Attendee Maya')).toBeInTheDocument();
    expect(screen.getByText('Midnight Resonance Symphony')).toBeInTheDocument();
    expect(screen.getByText('TKT-CON-A1-11AA')).toBeInTheDocument();
    expect(screen.getByText('A1')).toBeInTheDocument();
    expect(screen.getByText('VIP')).toBeInTheDocument();

    // Return immediately to camera scanner
    fireEvent.click(screen.getByRole('button', { name: /Scan Next Ticket/i }));
    expect(await screen.findByText('Scan Ticket QR')).toBeInTheDocument();

    // Second scan -> ALREADY SCANNED
    mockJsQr.mockReturnValueOnce({ data: 'ep1.tokenA.sig2' });
    expect(await screen.findByText('ALREADY SCANNED')).toBeInTheDocument();
    const deniedDialog = screen.getByRole('alertdialog');
    expect(within(deniedDialog).getByText('ENTRY DENIED')).toBeInTheDocument();
    expect(within(deniedDialog).getByText('GATE-01')).toBeInTheDocument();
    expect(within(deniedDialog).getByText('Gate Operator North')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Resume Scanner/i }));
    expect(await screen.findByText('Scan Ticket QR')).toBeInTheDocument();

    // Third scan -> INVALID
    mockJsQr.mockReturnValueOnce({ data: 'bad-token' });
    expect(await screen.findByText('INVALID TICKET')).toBeInTheDocument();
    expect(screen.getByText('Ticket has been cancelled')).toBeInTheDocument();
    expect(validateSpy).toHaveBeenCalledTimes(3);
  });

  it('allows selecting arriving members with checkboxes on a Group Pass and leaves late members waiting', async () => {
    getUserMediaMock.mockResolvedValue({
      getTracks: () => [{ stop: stopTrack }]
    });

    vi.spyOn(api, 'validateGateQr').mockResolvedValueOnce({
      status: 'GROUP_CHECKIN',
      entryAllowed: false,
      ticketId: 'TKT-GRP-CON-99FF',
      eventName: 'Midnight Resonance Symphony',
      seatLabel: 'A1, A2, A3, A4',
      passType: 'group',
      seatCount: 4,
      attendeeName: 'Attendee Maya',
      ticketCategory: 'Group (4 seats)',
      allSeats: ['A1', 'A2', 'A3', 'A4'],
      checkedInSeats: [
        {
          seatLabel: 'A1',
          verifiedAt: '2026-12-12T10:40:00.000Z',
          gateId: 'GATE-01',
          verifiedByName: 'Gate Operator North'
        }
      ],
      remainingSeats: ['A2', 'A3', 'A4'],
      gateId: 'GATE-01'
    });

    const admitSpy = vi.spyOn(api, 'admitGroupSeats').mockResolvedValueOnce({
      status: 'VALID',
      entryAllowed: true,
      ticketId: 'TKT-GRP-CON-99FF',
      eventName: 'Midnight Resonance Symphony',
      seatLabel: 'A2, A3',
      passType: 'group',
      seatCount: 4,
      admittedSeats: ['A2', 'A3'],
      checkedInCount: 3,
      remainingCount: 1,
      remainingSeats: ['A4'],
      attendeeName: 'Attendee Maya',
      ticketCategory: 'Group (3/4 entered)',
      verifiedAt: '2026-12-12T10:50:00.000Z',
      gateId: 'GATE-01'
    });

    renderValidator();
    await screen.findByText('Scan Ticket QR');

    mockJsQr.mockReturnValueOnce({ data: 'ep1.groupToken.sig' });
    expect(await screen.findByText('Group Pass Check-In')).toBeInTheDocument();
    expect(screen.getByText('Total Members')).toBeInTheDocument();

    const checkboxA1 = screen.getByRole('checkbox', { name: /Seat A1/i });
    const checkboxA2 = screen.getByRole('checkbox', { name: /Seat A2/i });
    const checkboxA3 = screen.getByRole('checkbox', { name: /Seat A3/i });
    expect(checkboxA1).toBeDisabled();
    expect(checkboxA1).toBeChecked();
    expect(checkboxA2).not.toBeChecked();

    fireEvent.click(checkboxA2);
    fireEvent.click(checkboxA3);

    const admitBtn = screen.getByRole('button', { name: /Admit Selected \(2\)/i });
    fireEvent.click(admitBtn);

    await waitFor(() => {
      expect(admitSpy).toHaveBeenCalledWith('validator-jwt', {
        qrToken: 'ep1.groupToken.sig',
        gateId: 'GATE-01',
        seatLabels: ['A2', 'A3']
      });
    });

    expect(await screen.findByText('VALID TICKET')).toBeInTheDocument();
    expect(screen.getByText(/Group Status: 3\/4 Entered/i)).toBeInTheDocument();
    expect(screen.getByText(/1 waiting \(A4\)/i)).toBeInTheDocument();
  });

  it('shows Add Validator button for admin users and allows creating a validator account with password', async () => {
    getUserMediaMock.mockResolvedValue({
      getTracks: () => [{ stop: stopTrack }]
    });

    localStorage.setItem('eventpulse_token', 'admin-jwt');
    localStorage.setItem(
      'eventpulse_user',
      JSON.stringify({
        id: 1,
        name: 'System Admin',
        email: 'admin@eventtb.com',
        role: 'admin',
        createdAt: '2026-01-01T00:00:00.000Z'
      })
    );

    vi.spyOn(api, 'getValidators').mockResolvedValueOnce({ validators: [] });
    const createSpy = vi.spyOn(api, 'createValidator').mockResolvedValueOnce({
      validator: {
        id: 22,
        name: 'Gate Staff East',
        email: 'east@eventtb.com',
        role: 'validator',
        createdAt: '2026-12-13T00:00:00.000Z'
      }
    });

    render(
      <AuthProvider>
        <ValidatorPage onNotify={vi.fn()} onExit={vi.fn()} />
      </AuthProvider>
    );

    const openBtn = await screen.findByRole('button', { name: /Add Validator/i });
    fireEvent.click(openBtn);

    fireEvent.change(await screen.findByLabelText(/Staff Name/i), {
      target: { value: 'Gate Staff East' }
    });
    fireEvent.change(screen.getByLabelText(/Login Email/i), {
      target: { value: 'east@eventtb.com' }
    });
    fireEvent.change(screen.getByLabelText(/^Password$/i), {
      target: { value: 'GatePass123' }
    });

    const dialog = screen.getByRole('dialog', { name: /Manage Gate Validator Accounts/i });
    fireEvent.click(within(dialog).getByRole('button', { name: /Add Validator/i }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledWith('admin-jwt', {
        name: 'Gate Staff East',
        email: 'east@eventtb.com',
        password: 'GatePass123'
      });
    });

    expect(await within(dialog).findByText('east@eventtb.com')).toBeInTheDocument();
  });
});

