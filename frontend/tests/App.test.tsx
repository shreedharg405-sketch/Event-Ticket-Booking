import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import App from '../src/App';

describe('Frontend App', () => {
  beforeEach(() => {
    localStorage.clear();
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
  });
});
