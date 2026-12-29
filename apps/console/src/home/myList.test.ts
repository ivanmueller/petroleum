import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

import { readList, useMyList } from './myList';

const A = { contractNo: 'X0001', saleDate: '2027-01-13' };
const B = { contractNo: 'X0002', saleDate: '2027-01-13' };

beforeEach(() => {
  localStorage.clear();
});

it('keeps a parcel for one person, over a reload, until it is taken off', () => {
  const { result } = renderHook(() => useMyList('one'));
  act(() => void result.current.toggle(A));
  expect(result.current.has(A)).toBe(true);
  expect(renderHook(() => useMyList('one')).result.current.has(A)).toBe(true);
  expect(renderHook(() => useMyList('two')).result.current.has(A)).toBe(false);
  // The same number in another sale is another parcel.
  expect(result.current.has({ ...A, saleDate: '2027-01-27' })).toBe(false);
  // One saved in another tab meanwhile stays.
  const other = renderHook(() => useMyList('one'));
  act(() => void other.result.current.toggle(B));
  act(() => void result.current.toggle(A));
  expect(result.current.has(A)).toBe(false);
  expect(readList('one')).toEqual(['2027-01-13 X0002']);
});

it('reads nothing from what is not a list, and says when the browser would not store', () => {
  localStorage.setItem('console-my-list:one', '{"x":1}');
  expect(readList('one')).toEqual([]);
  localStorage.setItem('console-my-list:one', 'not json');
  const { result } = renderHook(() => useMyList('one'));
  const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw new Error('full');
  });
  let kept = true;
  act(() => {
    kept = result.current.toggle(A);
  });
  full.mockRestore();
  expect(kept).toBe(false);
  expect(result.current.has(A)).toBe(false);
});
