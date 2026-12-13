import React, { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  ChevronDown,
  LogOut,
  Mail,
  QrCode,
  ScanLine,
  ShieldCheck,
  Ticket,
  User as UserIcon
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useBackNavigation } from '../hooks/useBackNavigation';

export type ActiveTab = 'events' | 'bookings' | 'tickets' | 'validator' | 'admin';

interface NavbarProps {
  activeTab: ActiveTab;
  onChangeTab: (tab: ActiveTab) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ activeTab, onChangeTab }) => {
  const { user, logout } = useAuth();
  const [profileMenu, setProfileMenu] = useState<'mobile' | 'desktop' | null>(null);
  const desktopProfileRef = useRef<HTMLDivElement | null>(null);
  const mobileProfileRef = useRef<HTMLDivElement | null>(null);

  useBackNavigation(profileMenu !== null, () => setProfileMenu(null));

  useEffect(() => {
    if (!profileMenu) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        !desktopProfileRef.current?.contains(target) &&
        !mobileProfileRef.current?.contains(target)
      ) {
        setProfileMenu(null);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setProfileMenu(null);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [profileMenu]);

  const renderProfilePopover = (which: 'mobile' | 'desktop') =>
    user && profileMenu === which ? (
      <div
        role="dialog"
        aria-label="Account details"
        className="absolute right-0 top-full z-50 mt-2 w-72 rounded-2xl border border-[#D4AF37]/50 bg-white p-4 shadow-xl"
      >
        <p className="text-[10px] font-bold uppercase tracking-wider text-[#B8860B]">
          Signed In Account
        </p>
        <div className="mt-2 flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#D4AF37]/60 bg-[#7B1E2B]/10 text-[#7B1E2B]">
            {user.role === 'admin' ? (
              <ShieldCheck className="h-4 w-4 text-[#B8860B]" />
            ) : (
              <UserIcon className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-[#4A0E17]">{user.name}</p>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-600">
              <Mail className="h-3.5 w-3.5 shrink-0 text-[#B8860B]" />
              <span className="truncate">{user.email}</span>
            </p>
            <span className="mt-2 inline-block rounded-full border border-[#D4AF37]/40 bg-[#D4AF37]/10 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#8A610C]">
              Role: {user.role}
            </span>
          </div>
        </div>
      </div>
    ) : null;
  const isAdmin = user?.role === 'admin';
  const canValidate = user?.role === 'admin' || user?.role === 'validator';

  const navItems: { id: ActiveTab; label: string; icon: React.ReactNode }[] = [
    { id: 'events', label: 'Events', icon: <Calendar className="h-4 w-4 shrink-0" /> },
    { id: 'bookings', label: 'Bookings', icon: <Ticket className="h-4 w-4 shrink-0" /> },
    { id: 'tickets', label: 'QR Tickets', icon: <QrCode className="h-4 w-4 shrink-0" /> }
  ];

  if (canValidate) {
    navItems.push({
      id: 'validator',
      label: 'Validator',
      icon: <ScanLine className="h-4 w-4 shrink-0" />
    });
  }

  if (isAdmin) {
    navItems.push({
      id: 'admin',
      label: 'Sales',
      icon: <BarChart3 className="h-4 w-4 shrink-0" />
    });
  }

  return (
    <header className="sticky top-0 z-30 border-b border-[#D4AF37]/40 bg-white/95 shadow-sm backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-col gap-3 px-3.5 py-3 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:py-3.5 lg:px-8">
        <div className="flex w-full items-center justify-between gap-2 lg:w-auto">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#D4AF37]/70 bg-gradient-to-br from-[#7B1E2B] to-[#521019] shadow-md shadow-[#7B1E2B]/20 sm:h-10 sm:w-10">
              <Ticket className="h-4 w-4 text-[#F3D88C] sm:h-5 sm:w-5" />
            </div>
            <div className="min-w-0">
              <span className="block truncate text-base font-bold tracking-tight text-[#4A0E17] sm:text-lg">
                EventPulse
              </span>
              <p className="hidden text-xs font-medium text-[#9A7216] sm:block">
                Seat Reservation &amp; QR Ticketing
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 lg:hidden">
            {user && (
              <div ref={mobileProfileRef} className="relative">
                <button
                  type="button"
                  onClick={() =>
                    setProfileMenu((prev) => (prev === 'mobile' ? null : 'mobile'))
                  }
                  aria-expanded={profileMenu === 'mobile'}
                  aria-label="View profile details"
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#D4AF37]/50 bg-stone-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-[#7B1E2B] transition hover:border-[#7B1E2B]"
                >
                  {user.role === 'admin' ? (
                    <ShieldCheck className="h-3.5 w-3.5 text-[#B8860B]" />
                  ) : (
                    <UserIcon className="h-3.5 w-3.5 text-[#7B1E2B]" />
                  )}
                  <span>{user.role}</span>
                  <ChevronDown className="h-3 w-3 text-stone-400" />
                </button>
                {renderProfilePopover('mobile')}
              </div>
            )}
            <button
              type="button"
              onClick={logout}
              aria-label="Logout"
              className="inline-flex items-center gap-1 rounded-xl border border-stone-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-stone-700 transition hover:border-[#7B1E2B] hover:bg-[#7B1E2B]/5 hover:text-[#7B1E2B]"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>

        <nav className="flex w-full flex-wrap items-center gap-1 rounded-xl border border-[#D4AF37]/40 bg-stone-50 p-1 lg:w-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeTab(item.id)}
              className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-2 text-xs font-semibold transition sm:flex-initial sm:px-3.5 sm:text-sm ${
                activeTab === item.id
                  ? 'bg-[#7B1E2B] text-white shadow-sm'
                  : 'text-stone-600 hover:bg-white hover:text-[#7B1E2B]'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="hidden items-center gap-3 lg:flex">
          {user && (
            <div ref={desktopProfileRef} className="relative">
              <button
                type="button"
                onClick={() =>
                  setProfileMenu((prev) => (prev === 'desktop' ? null : 'desktop'))
                }
                aria-expanded={profileMenu === 'desktop'}
                aria-label="View profile details"
                className="flex items-center gap-2 rounded-full border border-[#D4AF37]/50 bg-stone-50 px-3 py-1.5 text-xs transition hover:border-[#7B1E2B] hover:bg-white"
              >
                {user.role === 'admin' ? (
                  <ShieldCheck className="h-4 w-4 text-[#B8860B]" />
                ) : (
                  <UserIcon className="h-4 w-4 text-[#7B1E2B]" />
                )}
                <span className="font-semibold text-stone-800">{user.name}</span>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${
                    user.role === 'admin'
                      ? 'border border-[#D4AF37]/50 bg-[#D4AF37]/20 text-[#8A610C]'
                      : 'bg-[#7B1E2B]/10 text-[#7B1E2B]'
                  }`}
                >
                  {user.role}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-stone-400 transition-transform ${
                    profileMenu === 'desktop' ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {renderProfilePopover('desktop')}
            </div>
          )}
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition hover:border-[#7B1E2B] hover:bg-[#7B1E2B]/5 hover:text-[#7B1E2B]"
          >
            <LogOut className="h-4 w-4" />
            <span>Logout</span>
          </button>
        </div>
      </div>
    </header>
  );
};
