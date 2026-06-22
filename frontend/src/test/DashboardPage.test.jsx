import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../context/authContext.js';
import { DashboardPage } from '../pages/DashboardPage.jsx';

const user = {
  _id: 'user-1',
  displayName: 'Dhanush Kumar',
  email: 'dhanush@example.com',
};

function renderDashboard() {
  return render(
    <AuthContext.Provider
      value={{ user, status: 'ready', logout: vi.fn() }}
    >
      <MemoryRouter initialEntries={['/']}>
        <Routes>
          <Route path="/" element={<DashboardPage />} />
          <Route path="/room/:roomId" element={<p>Room destination</p>} />
        </Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('DashboardPage', () => {
  it('validates room codes before navigating', () => {
    renderDashboard();
    fireEvent.change(screen.getByLabelText('Room code'), {
      target: { value: 'ABC' },
    });
    fireEvent.click(screen.getByLabelText('Join room'));
    expect(screen.getByText('Enter the 8-character room code')).toBeInTheDocument();
  });

  it('starts a new room through the room route', () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: /start a new meeting/i }));
    expect(screen.getByText('Room destination')).toBeInTheDocument();
  });
});

