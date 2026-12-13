import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from '../src/App';
import { AuthProvider } from '../src/context/AuthContext';
import { Navbar } from '../src/components/Navbar';
import { resetBackNavigationStateForTests } from '../src/hooks/useBackNavigation';
import { api } from '../src/services/api';

describe('Frontend App', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    resetBackNavigationStateForTests();
    vi.restoreAllMocks();
  });

  it('renders the EventPulse authentication view when logged out', () => {
    render(<App />);
    expect(screen.getByText(/EventPulse/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
  });

  it('switches between Login and Register modes and populates demo credentials', () => {
    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /^Register$/i }));
    expect(screen.getByPlaceholderText('Alex Morgan')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Account/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Demo Admin/i }));
    expect(screen.getByPlaceholderText('you@example.com')).toHaveValue('admin@eventtb.com');

    const passwordInput = screen.getByPlaceholderText('Minimum 6 characters');
    expect(passwordInput).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect(passwordInput).toHaveAttribute('type', 'text');
    fireEvent.click(screen.getByRole('button', { name: /Hide password/i }));
    expect(passwordInput).toHaveAttribute('type', 'password');

    // Switching from Login to Register clears the password and resets visibility
    fireEvent.change(passwordInput, { target: { value: 'MySecret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Show password/i }));
    expect(passwordInput).toHaveValue('MySecret123');
    expect(passwordInput).toHaveAttribute('type', 'text');

    fireEvent.click(screen.getByRole('button', { name: /^Register$/i }));
    expect(passwordInput).toHaveValue('');
    expect(passwordInput).toHaveAttribute('type', 'password');
  });

  it('plays the 3D golden ticket intro on page load/reload without showing replay on the login form', async () => {
    vi.useFakeTimers();
    try {
      render(<App />);

      const introStatus = screen.getByRole('status', {
        name: /EventPulse brand introduction/i
      });
      expect(introStatus).toBeInTheDocument();
      expect(screen.getByText('EXPERIENCES BEYOND EXPECTATIONS')).toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /Replay intro animation/i })
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: /Skip Intro/i })
      ).not.toBeInTheDocument();

      // Advance past fall, tear, reveal, and completion timeout (4800ms)
      act(() => {
        vi.advanceTimersByTime(5000);
      });
    } finally {
      vi.useRealTimers();
    }

    // Flush Framer Motion AnimatePresence exit transition inside act(...) cleanly
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 750));
    });
    await waitFor(
      () => {
        expect(
          screen.queryByRole('status', { name: /EventPulse brand introduction/i })
        ).not.toBeInTheDocument();
      },
      { timeout: 1500 }
    );

    // Switching tabs in Login/Register does not replay the intro
    fireEvent.click(screen.getByRole('button', { name: /^Register$/i }));
    expect(
      screen.queryByRole('status', { name: /EventPulse brand introduction/i })
    ).not.toBeInTheDocument();
  });

  it('opens user name and email details when clicking the Navbar user pill and hides intro replay buttons', () => {
    localStorage.setItem('eventpulse_token', 'jwt-token');
    localStorage.setItem(
      'eventpulse_user',
      JSON.stringify({
        id: 3,
        name: 'Alex Morgan',
        email: 'user@eventtb.com',
        role: 'user',
        createdAt: '2026-01-01T00:00:00.000Z'
      })
    );

    render(
      <AuthProvider>
        <Navbar activeTab="events" onChangeTab={vi.fn()} />
      </AuthProvider>
    );

    expect(screen.queryByRole('button', { name: /Replay intro/i })).not.toBeInTheDocument();
    expect(screen.queryByText('user@eventtb.com')).not.toBeInTheDocument();

    const profileTriggers = screen.getAllByRole('button', {
      name: /View profile details/i
    });
    fireEvent.click(profileTriggers[0]);

    expect(screen.getByRole('dialog', { name: /Account details/i })).toBeInTheDocument();
    expect(screen.getByText('user@eventtb.com')).toBeInTheDocument();
  });

  it('supports Forgot Password flow with 6-digit email verification code and password reset', async () => {
    const forgotSpy = vi.spyOn(api, 'forgotPassword').mockResolvedValueOnce({
      message: 'If an account exists for this email, a 6-digit verification code has been sent.',
      deliveryMode: 'sandbox',
      devCode: '654321'
    });
    const resetSpy = vi.spyOn(api, 'resetPassword').mockResolvedValueOnce({
      message: 'Password reset successful. You can now sign in with your new password.'
    });

    render(<App />);

    fireEvent.click(screen.getByRole('button', { name: /Forgot password\?/i }));
    expect(screen.getByText('Reset Your Password')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'user@eventtb.com' }
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Code/i }));

    await waitFor(() => {
      expect(forgotSpy).toHaveBeenCalledWith('user@eventtb.com');
    });

    expect(await screen.findByText('654321')).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText('123456'), {
      target: { value: '654321' }
    });
    fireEvent.change(screen.getByPlaceholderText('Minimum 6 characters'), {
      target: { value: 'BrandNewPass99' }
    });
    fireEvent.click(screen.getByRole('button', { name: /^Reset Password$/i }));

    await waitFor(() => {
      expect(resetSpy).toHaveBeenCalledWith({
        email: 'user@eventtb.com',
        code: '654321',
        newPassword: 'BrandNewPass99'
      });
    });

    expect(await screen.findByRole('button', { name: /Sign In/i })).toBeInTheDocument();
  });

  it('handles mobile swipe-back (popstate) across Forgot Password steps and Navbar profile popover', async () => {
    vi.spyOn(api, 'forgotPassword').mockResolvedValueOnce({
      message: 'Sent',
      deliveryMode: 'sandbox',
      devCode: '112233'
    });

    const { unmount } = render(<App />);

    // Enter Forgot Password -> Step 2 (confirm)
    fireEvent.click(screen.getByRole('button', { name: /Forgot password\?/i }));
    fireEvent.change(screen.getByPlaceholderText('you@example.com'), {
      target: { value: 'user@eventtb.com' }
    });
    fireEvent.click(screen.getByRole('button', { name: /Send Reset Code/i }));
    expect(await screen.findByText('112233')).toBeInTheDocument();

    // First mobile back swipe: Step 2 (code) -> Step 1 (email request)
    act(() => {
      window.history.replaceState({ __epDepth: 1 }, '');
      window.dispatchEvent(new PopStateEvent('popstate', { state: { __epDepth: 1 } }));
    });
    expect(screen.getByRole('button', { name: /Send Reset Code/i })).toBeInTheDocument();

    // Second mobile back swipe: Step 1 -> Login
    act(() => {
      window.history.replaceState({ __epDepth: 0 }, '');
      window.dispatchEvent(new PopStateEvent('popstate', { state: { __epDepth: 0 } }));
    });
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
    unmount();

    // Navbar profile popover closes on mobile swipe-back
    localStorage.setItem('eventpulse_token', 'jwt-token');
    localStorage.setItem(
      'eventpulse_user',
      JSON.stringify({
        id: 3,
        name: 'Alex Morgan',
        email: 'user@eventtb.com',
        role: 'user',
        createdAt: '2026-01-01T00:00:00.000Z'
      })
    );

    render(
      <AuthProvider>
        <Navbar activeTab="events" onChangeTab={vi.fn()} />
      </AuthProvider>
    );

    fireEvent.click(
      screen.getAllByRole('button', { name: /View profile details/i })[0]
    );
    expect(screen.getByRole('dialog', { name: /Account details/i })).toBeInTheDocument();

    act(() => {
      window.history.replaceState({ __epDepth: 0 }, '');
      window.dispatchEvent(new PopStateEvent('popstate', { state: { __epDepth: 0 } }));
    });
    expect(
      screen.queryByRole('dialog', { name: /Account details/i })
    ).not.toBeInTheDocument();
  });
});
