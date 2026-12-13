import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CameraOff,
  CheckCircle2,
  LogOut,
  RefreshCw,
  ShieldAlert,
  UserPlus,
  Users,
  X,
  XCircle
} from 'lucide-react';
import { ValidatorAccountsPanel } from '../components/ValidatorAccountsPanel';
import { useAuth } from '../context/AuthContext';
import { useBackNavigation } from '../hooks/useBackNavigation';
import { api } from '../services/api';
import type { GateValidationResult } from '../types';
import { playScannerTone } from '../utils/scannerAudio';

interface ValidatorPageProps {
  onNotify?: (type: 'success' | 'error', text: string) => void;
  onExit?: () => void;
}

type ScannerStatus =
  | 'initializing'
  | 'scanning'
  | 'processing'
  | 'result'
  | 'camera_error';

const AUTO_RESUME_VALID_SECONDS = 4;

export const ValidatorPage: React.FC<ValidatorPageProps> = ({
  onNotify,
  onExit
}) => {
  const { token, user, logout } = useAuth();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const processingRef = useRef(false);

  const [status, setStatus] = useState<ScannerStatus>('initializing');
  const [gateId, setGateId] = useState('GATE-01');
  const [cameraError, setCameraError] = useState<{
    title: string;
    detail: string;
  } | null>(null);
  const [scanResult, setScanResult] = useState<GateValidationResult | null>(null);
  const [scannedQrToken, setScannedQrToken] = useState<string | null>(null);
  const [selectedGroupSeats, setSelectedGroupSeats] = useState<string[]>([]);
  const [submittingGroup, setSubmittingGroup] = useState(false);
  const [manageValidatorsOpen, setManageValidatorsOpen] = useState(false);
  const [countdown, setCountdown] = useState<number>(AUTO_RESUME_VALID_SECONDS);

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const startCamera = useCallback(async () => {
    stopCameraStream();
    processingRef.current = false;
    setScanResult(null);
    setScannedQrToken(null);
    setSelectedGroupSeats([]);
    setCameraError(null);
    setStatus('initializing');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraError({
        title: 'Camera Unsupported on This Browser',
        detail:
          'Your browser or context does not expose camera access. Use HTTPS or localhost on a camera-equipped device.'
      });
      setStatus('camera_error');
      return;
    }

    try {
      const acquireRearStream = async (): Promise<MediaStream> => {
        try {
          const exactStream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { exact: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 }
            },
            audio: false
          });
          return exactStream;
        } catch (err) {
          const name = err instanceof Error ? err.name : '';
          if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
            throw err;
          }

          // Try finding an explicitly labeled rear/back camera via enumerateDevices before falling back
          if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
            const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
            const rearCameras = devices.filter(
              (d) =>
                d.kind === 'videoinput' &&
                /back|rear|environment|world|trid/i.test(d.label) &&
                !/front|selfie|user/i.test(d.label)
            );
            const preferredRear = rearCameras[rearCameras.length - 1];
            if (preferredRear?.deviceId) {
              return navigator.mediaDevices.getUserMedia({
                video: {
                  deviceId: { exact: preferredRear.deviceId },
                  width: { ideal: 1280 },
                  height: { ideal: 720 }
                },
                audio: false
              });
            }
          }

          return navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 }
            },
            audio: false
          });
        }
      };

      const stream = await acquireRearStream();

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setStatus('scanning');
    } catch (err) {
      const errName = err instanceof Error ? err.name : '';
      if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
        setCameraError({
          title: 'Camera Permission Required',
          detail:
            'Please allow camera access in your browser settings to scan attendee QR tickets.'
        });
      } else {
        setCameraError({
          title: 'Camera Unavailable',
          detail:
            err instanceof Error
              ? err.message
              : 'Could not initialize device camera for QR scanning.'
        });
      }
      setStatus('camera_error');
    }
  }, [stopCameraStream]);

  useEffect(() => {
    startCamera();
    return () => {
      stopCameraStream();
    };
  }, [startCamera, stopCameraStream]);

  const submitQrToken = useCallback(
    async (qrToken: string) => {
      if (!token || processingRef.current) return;
      processingRef.current = true;
      setStatus('processing');

      try {
        const result = await api.validateGateQr(token, {
          qrToken,
          gateId
        });
        setScanResult(result);
        setScannedQrToken(qrToken);
        setSelectedGroupSeats([]);
        setStatus('result');
        if (result.status === 'VALID') {
          playScannerTone('valid');
          setCountdown(AUTO_RESUME_VALID_SECONDS);
        } else if (result.status !== 'GROUP_CHECKIN') {
          playScannerTone('denied');
        }
      } catch (err) {
        const reason =
          err instanceof Error ? err.message : 'Unable to reach gate validation server';
        setScanResult({
          status: 'INVALID',
          entryAllowed: false,
          reason
        });
        setStatus('result');
        playScannerTone('denied');
        onNotify?.('error', reason);
      }
    },
    [token, gateId, onNotify]
  );

  // Continuous QR frame decoding loop while camera is actively scanning
  useEffect(() => {
    if (status !== 'scanning') return;

    const timer = window.setInterval(() => {
      if (processingRef.current) return;
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;
      if (video.readyState < 2 || video.videoWidth === 0 || video.videoHeight === 0) {
        return;
      }

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'dontInvert'
      });

      if (decoded?.data) {
        void submitQrToken(decoded.data);
      }
    }, 120);

    return () => {
      window.clearInterval(timer);
    };
  }, [status, submitQrToken]);

  const resumeScanning = useCallback(() => {
    processingRef.current = false;
    setScanResult(null);
    setScannedQrToken(null);
    setSelectedGroupSeats([]);
    setSubmittingGroup(false);
    setStatus(streamRef.current ? 'scanning' : 'initializing');
    if (!streamRef.current) {
      void startCamera();
    }
  }, [startCamera]);

  useBackNavigation(status === 'result', resumeScanning);
  useBackNavigation(manageValidatorsOpen, () => setManageValidatorsOpen(false));

  const toggleGroupSeat = (seatLabel: string) => {
    setSelectedGroupSeats((prev) =>
      prev.includes(seatLabel)
        ? prev.filter((s) => s !== seatLabel)
        : [...prev, seatLabel]
    );
  };

  const handleConfirmGroupEntry = async () => {
    if (!token || !scannedQrToken || selectedGroupSeats.length === 0) return;
    setSubmittingGroup(true);
    try {
      const result = await api.admitGroupSeats(token, {
        qrToken: scannedQrToken,
        gateId,
        seatLabels: selectedGroupSeats
      });
      setScanResult(result);
      setSelectedGroupSeats([]);
      if (result.status === 'VALID') {
        playScannerTone('valid');
        setCountdown(AUTO_RESUME_VALID_SECONDS);
      } else {
        playScannerTone('denied');
      }
    } catch (err) {
      const reason =
        err instanceof Error ? err.message : 'Unable to admit selected group members';
      setScanResult({
        status: 'INVALID',
        entryAllowed: false,
        reason
      });
      playScannerTone('denied');
      onNotify?.('error', reason);
    } finally {
      setSubmittingGroup(false);
    }
  };

  // Automatic return to camera mode after valid scan so gate lines keep moving smoothly
  useEffect(() => {
    if (status !== 'result' || scanResult?.status !== 'VALID') return;

    const interval = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev <= 1) {
          resumeScanning();
          return AUTO_RESUME_VALID_SECONDS;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      window.clearInterval(interval);
    };
  }, [status, scanResult?.status, resumeScanning]);

  const handleExitAction = () => {
    stopCameraStream();
    if (onExit) {
      onExit();
    } else {
      logout();
    }
  };

  return (
    <div className="relative flex min-h-screen w-full flex-col bg-[#FAF7F2] text-stone-900 select-none overflow-hidden">
      {/* Hidden offscreen canvas for continuous QR decoding */}
      <canvas ref={canvasRef} className="hidden" aria-hidden="true" />

      {/* Maroon & Gold Gate Scanner Header matching Navbar */}
      <header className="relative z-20 flex flex-wrap items-center justify-between gap-3 border-b border-[#D4AF37]/40 bg-white/95 px-4 py-3 shadow-sm backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#D4AF37]/70 bg-gradient-to-br from-[#7B1E2B] to-[#521019] shadow-md shadow-[#7B1E2B]/20">
            <Camera className="h-5 w-5 text-[#F3D88C]" />
          </div>
          <div>
            <h1 className="text-base font-extrabold tracking-tight text-[#4A0E17] sm:text-lg">
              Gate Ticket Validator
            </h1>
            <div className="flex items-center gap-2 text-xs text-stone-600">
              <span
                className={`inline-block h-2 w-2 rounded-full ${
                  status === 'scanning'
                    ? 'bg-emerald-500 animate-pulse'
                    : status === 'camera_error'
                    ? 'bg-[#7B1E2B]'
                    : 'bg-[#D4AF37]'
                }`}
              />
              <span>
                {status === 'scanning'
                  ? 'Scanner ready'
                  : status === 'initializing'
                  ? 'Starting camera...'
                  : status === 'processing'
                  ? 'Verifying ticket...'
                  : status === 'camera_error'
                  ? 'Camera unavailable'
                  : 'Scan processed'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="flex items-center rounded-xl border border-[#D4AF37]/40 bg-stone-50 p-0.5 text-[11px] font-bold"
            role="group"
            aria-label="Select gate station"
          >
            {(['GATE-01', 'GATE-02', 'GATE-03'] as const).map((station) => (
              <button
                key={station}
                type="button"
                onClick={() => setGateId(station)}
                className={`rounded-lg px-2.5 py-1 transition ${
                  gateId === station
                    ? 'bg-[#7B1E2B] text-white shadow-sm'
                    : 'text-stone-600 hover:bg-white hover:text-[#7B1E2B]'
                }`}
              >
                {station}
              </button>
            ))}
          </div>

          {user?.role === 'admin' && (
            <button
              type="button"
              onClick={() => setManageValidatorsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#D4AF37]/60 bg-gradient-to-r from-[#7B1E2B] to-[#5E141F] px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:from-[#8F2433] hover:to-[#701926]"
            >
              <UserPlus className="h-3.5 w-3.5 text-[#F3D88C]" />
              <span>Add Validator</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleExitAction}
            aria-label={user?.role === 'validator' ? 'Logout' : 'Exit scanner'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 transition hover:border-[#7B1E2B] hover:bg-[#7B1E2B]/5 hover:text-[#7B1E2B]"
          >
            {user?.role === 'validator' ? (
              <LogOut className="h-3.5 w-3.5" />
            ) : (
              <ArrowLeft className="h-3.5 w-3.5" />
            )}
            <span>{user?.role === 'validator' ? 'Logout' : 'Back'}</span>
          </button>
        </div>
      </header>

      {/* Main Full-Viewport Camera Viewfinder */}
      <main className="relative flex flex-1 flex-col items-center justify-center p-4 sm:p-6">
        {status === 'camera_error' && cameraError ? (
          <div className="mx-auto flex max-w-md flex-col items-center rounded-3xl border border-[#D4AF37]/50 bg-white p-8 text-center shadow-xl">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#7B1E2B]/20 bg-[#7B1E2B]/10 text-[#7B1E2B]">
              <CameraOff className="h-8 w-8" />
            </div>
            <h2 className="text-xl font-extrabold text-[#4A0E17]">{cameraError.title}</h2>
            <p className="mt-2 text-sm text-stone-600">{cameraError.detail}</p>
            <button
              type="button"
              onClick={() => void startCamera()}
              className="mt-6 inline-flex items-center gap-2 rounded-xl border border-[#D4AF37]/60 bg-gradient-to-r from-[#7B1E2B] to-[#5E141F] px-6 py-3 text-sm font-bold text-white shadow-md shadow-[#7B1E2B]/20 transition hover:from-[#8F2433] hover:to-[#701926]"
            >
              <RefreshCw className="h-4 w-4 text-[#F3D88C]" />
              Retry Camera
            </button>
          </div>
        ) : (
          <div className="flex w-full max-w-2xl flex-col items-center">
            <div className="mb-4 text-center">
              <h2 className="text-xl font-extrabold tracking-tight text-[#4A0E17] sm:text-2xl">
                Scan Ticket QR
              </h2>
              <p className="mt-1 text-xs font-medium text-stone-500 sm:text-sm">
                Position the ticket QR inside the camera frame
              </p>
            </div>

            {/* Live Camera Preview Frame */}
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-3xl border-2 border-[#7B1E2B]/70 bg-black shadow-xl ring-4 ring-[#D4AF37]/20">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-cover"
              />

              {/* Centered QR Target Frame Overlay with Subtle Scan Line */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20">
                <div className="relative h-56 w-56 sm:h-64 sm:w-64">
                  <span className="absolute left-0 top-0 h-8 w-8 rounded-tl-xl border-l-4 border-t-4 border-[#F3D88C]" />
                  <span className="absolute right-0 top-0 h-8 w-8 rounded-tr-xl border-r-4 border-t-4 border-[#F3D88C]" />
                  <span className="absolute bottom-0 left-0 h-8 w-8 rounded-bl-xl border-b-4 border-l-4 border-[#F3D88C]" />
                  <span className="absolute bottom-0 right-0 h-8 w-8 rounded-br-xl border-b-4 border-r-4 border-[#F3D88C]" />

                  {status === 'scanning' && (
                    <motion.div
                      animate={{ y: [12, 210, 12] }}
                      transition={{
                        duration: 2.2,
                        repeat: Infinity,
                        ease: 'easeInOut'
                      }}
                      className="mx-3 h-0.5 rounded-full bg-emerald-400 shadow-[0_0_12px_2px_rgba(52,211,153,0.9)]"
                    />
                  )}
                </div>
              </div>

              {status === 'initializing' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#4A0E17]/85">
                  <RefreshCw className="h-8 w-8 animate-spin text-[#F3D88C]" />
                  <p className="text-sm font-semibold text-white">
                    Starting camera preview...
                  </p>
                </div>
              )}

              {status === 'processing' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#4A0E17]/80 backdrop-blur-xs">
                  <RefreshCw className="h-8 w-8 animate-spin text-[#F3D88C]" />
                  <p className="text-sm font-bold text-white">
                    Verifying with gate server...
                  </p>
                </div>
              )}
            </div>

            <p className="mt-4 text-center text-xs text-stone-500">
              Station <span className="font-bold text-[#7B1E2B]">{gateId}</span> &middot;
              Operator: <span className="font-semibold text-[#4A0E17]">{user?.name}</span>
            </p>
          </div>
        )}

        {/* Full-Screen Validation Outcome Overlays (VALID / ALREADY_USED / INVALID) */}
        <AnimatePresence>
          {status === 'result' && scanResult && (
            <motion.div
              initial={{ opacity: 0, scale: 0.97 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.97 }}
              transition={{ duration: 0.18 }}
              className={`fixed inset-0 z-50 flex flex-col items-center justify-center p-4 sm:p-6 ${
                scanResult.status === 'VALID'
                  ? 'bg-emerald-600 text-white'
                  : scanResult.status === 'GROUP_CHECKIN'
                  ? 'bg-[#FAF7F2]/95 text-stone-900 backdrop-blur-md'
                  : scanResult.status === 'ALREADY_USED'
                  ? 'bg-[#7B1E2B] text-white'
                  : 'bg-[#5E141F] text-white'
              }`}
              role="alertdialog"
              aria-live="assertive"
            >
              {scanResult.status === 'GROUP_CHECKIN' && (() => {
                const checkedInMap = new Map(
                  scanResult.checkedInSeats.map((c) => [c.seatLabel, c])
                );
                const allWaitingSelected =
                  scanResult.remainingSeats.length > 0 &&
                  scanResult.remainingSeats.every((s) => selectedGroupSeats.includes(s));

                return (
                  <div className="w-full max-w-lg rounded-3xl border border-[#D4AF37]/60 bg-white p-6 shadow-2xl sm:p-7">
                    <div className="flex items-start justify-between gap-3 border-b border-stone-200 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/60 bg-gradient-to-br from-[#7B1E2B] to-[#521019] text-[#F3D88C] shadow-md">
                          <Users className="h-5 w-5" />
                        </div>
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-[#B8860B]">
                            Group Pass Check-In
                          </span>
                          <h2 className="text-lg font-extrabold text-[#4A0E17] sm:text-xl">
                            {scanResult.eventName}
                          </h2>
                          <p className="text-xs text-stone-500">
                            Holder: <strong className="text-stone-800">{scanResult.attendeeName}</strong> &middot;{' '}
                            <span className="font-mono">{scanResult.ticketId}</span>
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Total / Entered / Waiting Summary */}
                    <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl border border-stone-200 bg-stone-50 p-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">
                          Total Members
                        </p>
                        <p className="mt-0.5 text-lg font-extrabold text-[#4A0E17]">
                          {scanResult.seatCount}
                        </p>
                      </div>
                      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
                          Entered
                        </p>
                        <p className="mt-0.5 text-lg font-extrabold text-emerald-800">
                          {scanResult.checkedInSeats.length}
                        </p>
                      </div>
                      <div className="rounded-xl border border-[#D4AF37]/50 bg-[#FFF9E8] p-2.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[#8A610C]">
                          Waiting
                        </p>
                        <p className="mt-0.5 text-lg font-extrabold text-[#7B1E2B]">
                          {scanResult.remainingSeats.length}
                        </p>
                      </div>
                    </div>

                    {/* Member Seat Checkboxes */}
                    <div className="mt-4">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <p className="text-xs font-bold uppercase tracking-wider text-stone-600">
                          Select Arriving Members
                        </p>
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedGroupSeats(
                              allWaitingSelected ? [] : [...scanResult.remainingSeats]
                            )
                          }
                          className="text-xs font-bold text-[#7B1E2B] hover:underline"
                        >
                          {allWaitingSelected
                            ? 'Clear selection'
                            : `Select All Waiting (${scanResult.remainingSeats.length})`}
                        </button>
                      </div>

                      <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                        {scanResult.allSeats.map((seat) => {
                          const existing = checkedInMap.get(seat);
                          const isEntered = Boolean(existing);
                          const isChecked = isEntered || selectedGroupSeats.includes(seat);

                          return (
                            <label
                              key={seat}
                              className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition ${
                                isEntered
                                  ? 'cursor-not-allowed border-emerald-200 bg-emerald-50/70 text-emerald-900'
                                  : isChecked
                                  ? 'cursor-pointer border-[#7B1E2B] bg-[#7B1E2B]/5 text-[#4A0E17]'
                                  : 'cursor-pointer border-stone-200 bg-white text-stone-800 hover:border-[#D4AF37]'
                              }`}
                            >
                              <div className="flex items-center gap-2.5">
                                <input
                                  type="checkbox"
                                  checked={isChecked}
                                  disabled={isEntered || submittingGroup}
                                  onChange={() => toggleGroupSeat(seat)}
                                  className="h-4 w-4 rounded border-stone-300 accent-[#7B1E2B]"
                                />
                                <span className="font-bold">Seat {seat}</span>
                              </div>
                              {existing ? (
                                <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800">
                                  Entered &middot; {existing.gateId} &middot;{' '}
                                  {new Date(existing.verifiedAt).toLocaleTimeString()}
                                </span>
                              ) : (
                                <span className="rounded-full border border-[#D4AF37]/50 bg-[#D4AF37]/15 px-2.5 py-0.5 text-[11px] font-bold text-[#8A610C]">
                                  Waiting
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    <div className="mt-5 flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={submittingGroup}
                        onClick={resumeScanning}
                        className="rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-semibold text-stone-700 transition hover:bg-stone-100 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={selectedGroupSeats.length === 0 || submittingGroup}
                        onClick={() => void handleConfirmGroupEntry()}
                        className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl border border-[#D4AF37]/60 bg-gradient-to-r from-[#7B1E2B] to-[#5E141F] px-5 py-3 text-sm font-bold text-white shadow-md shadow-[#7B1E2B]/20 transition hover:from-[#8F2433] hover:to-[#701926] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-4 w-4 text-[#F3D88C]" />
                        {submittingGroup
                          ? 'Admitting...'
                          : `Admit Selected (${selectedGroupSeats.length})`}
                      </button>
                    </div>
                  </div>
                );
              })()}

              {scanResult.status === 'VALID' && (
                <div className="w-full max-w-lg rounded-3xl border border-white/25 bg-black/15 p-7 text-center shadow-2xl backdrop-blur-md">
                  <CheckCircle2 className="mx-auto mb-3 h-20 w-20 text-white" />
                  <h2 className="text-3xl font-black tracking-tight sm:text-4xl">
                    VALID TICKET
                  </h2>
                  <p className="mt-1 text-lg font-extrabold tracking-widest text-emerald-100">
                    ENTRY ALLOWED
                  </p>
                  {(scanResult.passType === 'group' || (scanResult.seatCount ?? 1) > 1) && (
                    <span className="mt-2 inline-block rounded-full border border-[#F3D88C]/60 bg-white/15 px-3 py-1 text-xs font-extrabold uppercase tracking-wider text-[#F3D88C]">
                      Group Pass &middot; Admit {scanResult.seatCount ?? 1} Guests
                    </span>
                  )}

                  <div className="mt-6 grid grid-cols-2 gap-3 rounded-2xl bg-white/15 p-4 text-left text-sm">
                    <div>
                      <p className="text-[11px] font-bold uppercase text-emerald-100/80">
                        Attendee
                      </p>
                      <p className="font-bold text-white">{scanResult.attendeeName}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase text-emerald-100/80">
                        Seat / Category
                      </p>
                      <p className="font-bold text-white">
                        <span>{scanResult.seatLabel}</span> &middot;{' '}
                        <span>{scanResult.ticketCategory}</span>
                      </p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-[11px] font-bold uppercase text-emerald-100/80">
                        Event
                      </p>
                      <p className="font-bold text-white">{scanResult.eventName}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase text-emerald-100/80">
                        Ticket ID
                      </p>
                      <p className="font-mono text-xs font-bold text-white">
                        {scanResult.ticketId}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase text-emerald-100/80">
                        Verified At
                      </p>
                      <p className="font-semibold text-white">
                        {new Date(scanResult.verifiedAt).toLocaleTimeString()}
                      </p>
                    </div>
                    {scanResult.passType === 'group' &&
                      scanResult.remainingCount !== undefined && (
                        <div className="col-span-2 rounded-xl border border-white/20 bg-black/15 px-3 py-2 text-xs">
                          <span className="font-bold text-[#F3D88C]">
                            Group Status: {scanResult.checkedInCount}/{scanResult.seatCount} Entered
                          </span>
                          {' · '}
                          <span className="text-emerald-50">
                            {scanResult.remainingCount === 0
                              ? 'All members entered'
                              : `${scanResult.remainingCount} waiting (${scanResult.remainingSeats?.join(', ')})`}
                          </span>
                        </div>
                      )}
                  </div>

                  <button
                    type="button"
                    onClick={resumeScanning}
                    className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-base font-extrabold text-emerald-800 shadow-lg transition hover:bg-emerald-50"
                  >
                    Scan Next Ticket ({countdown}s)
                  </button>
                </div>
              )}

              {scanResult.status === 'ALREADY_USED' && (
                <div className="w-full max-w-lg rounded-3xl border border-white/25 bg-black/20 p-7 text-center shadow-2xl backdrop-blur-md">
                  <XCircle className="mx-auto mb-3 h-20 w-20 text-white" />
                  <h2 className="text-3xl font-black tracking-tight sm:text-4xl">
                    ALREADY SCANNED
                  </h2>
                  <p className="mt-1 text-lg font-extrabold tracking-widest text-red-100">
                    ENTRY DENIED
                  </p>

                  <div className="mt-6 grid grid-cols-2 gap-3 rounded-2xl bg-white/15 p-4 text-left text-sm">
                    <div className="col-span-2">
                      <p className="text-[11px] font-bold uppercase text-red-100/80">
                        Event
                      </p>
                      <p className="font-bold text-white">{scanResult.eventName}</p>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase text-red-100/80">
                        Ticket ID
                      </p>
                      <p className="font-mono text-xs font-bold text-white">
                        {scanResult.ticketId}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase text-red-100/80">
                        Original Gate
                      </p>
                      <p className="font-bold text-white">
                        {scanResult.previousGateId || 'Unknown'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase text-red-100/80">
                        Original Scan Time
                      </p>
                      <p className="font-semibold text-white">
                        {scanResult.previouslyVerifiedAt
                          ? new Date(scanResult.previouslyVerifiedAt).toLocaleString()
                          : 'Recorded'}
                      </p>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold uppercase text-red-100/80">
                        Verified By
                      </p>
                      <p className="font-semibold text-white">
                        {scanResult.verifiedByName || 'Gate Staff'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={resumeScanning}
                    className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-base font-extrabold text-red-800 shadow-lg transition hover:bg-red-50"
                  >
                    Resume Scanner
                  </button>
                </div>
              )}

              {scanResult.status === 'INVALID' && (
                <div className="w-full max-w-lg rounded-3xl border border-amber-300/35 bg-black/20 p-7 text-center shadow-2xl backdrop-blur-md">
                  <div className="mx-auto mb-3 flex h-20 w-20 items-center justify-center rounded-full bg-amber-400/20">
                    <ShieldAlert className="h-12 w-12 text-amber-300" />
                  </div>
                  <h2 className="text-3xl font-black tracking-tight sm:text-4xl">
                    INVALID TICKET
                  </h2>
                  <p className="mt-1 text-lg font-extrabold tracking-widest text-amber-200">
                    ENTRY DENIED
                  </p>

                  <div className="mt-6 flex items-center justify-center gap-2 rounded-2xl bg-white/15 px-4 py-4 text-sm font-semibold text-white">
                    <AlertTriangle className="h-5 w-5 shrink-0 text-amber-300" />
                    <span>{scanResult.reason}</span>
                  </div>

                  <button
                    type="button"
                    onClick={resumeScanning}
                    className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-white px-6 py-3.5 text-base font-extrabold text-rose-900 shadow-lg transition hover:bg-rose-50"
                  >
                    Resume Scanner
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {user?.role === 'admin' && manageValidatorsOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-stone-950/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Manage Gate Validator Accounts"
        >
          <div className="relative max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#D4AF37]/60 bg-[#FAF7F2] p-4 shadow-2xl sm:p-5">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-[#B8860B]">
                Admin Staff Management
              </span>
              <button
                type="button"
                onClick={() => setManageValidatorsOpen(false)}
                aria-label="Close validator manager"
                className="rounded-lg p-1 text-stone-500 transition hover:bg-stone-200 hover:text-stone-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <ValidatorAccountsPanel onNotify={onNotify} />
          </div>
        </div>
      )}
    </div>
  );
};
