import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes, useNavigate } from 'react-router-dom';
import { beforeEach, expect, it } from 'vitest';
import { useKeptPlace, useKeptState } from './useReturn';

function List() {
  const [open, setOpen] = useKeptState('open', false);
  useKeptPlace(true);
  return <><button onClick={() => setOpen(true)}>Open</button>{open && <p>More rows</p>}<Link to="/row">Row</Link></>;
}
function Detail() {
  const navigate = useNavigate();
  return <><button onClick={() => navigate(-1)}>Back</button><Link to="/list">List</Link></>;
}

beforeEach(() => {
  document.body.scrollTop = 0;
  render(<MemoryRouter initialEntries={['/row']}><Routes><Route path="/list" element={<List />} /><Route path="/row" element={<Detail />} /></Routes></MemoryRouter>);
  fireEvent.click(screen.getByRole('link', { name: 'List' }));
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  document.body.scrollTop = 640;
  fireEvent.click(screen.getByRole('link', { name: 'Row' }));
  document.body.scrollTop = 0;
});

it('brings a person back to where they were in a list', () => {
  fireEvent.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByText('More rows')).toBeInTheDocument();
  expect(document.body.scrollTop).toBe(640);
});

it('starts a page afresh when it is opened from a link', () => {
  fireEvent.click(screen.getByRole('link', { name: 'List' }));
  expect(screen.queryByText('More rows')).toBeNull();
  expect(document.body.scrollTop).toBe(0);
});
