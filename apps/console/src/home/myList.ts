// The parcels a person saved to My list (F-550-3), in this browser's own storage until lists are kept
// with the account: nothing of them leaves it. Kept under the person's ID, so another person who signs
// in here sees their own; it stays after sign-out, as a list saved is meant to. A parcel is known by its
// sale and number, as published: a later load may give it another ID. The one thing the console stores.

import { useState } from 'react';

import type { SaleParcel } from '../api/landSales';

type Named = Pick<SaleParcel, 'contractNo' | 'saleDate'>;

const storeOf = (userId: string) => `console-my-list:${userId}`;
const keyOf = ({ contractNo, saleDate }: Named) => `${saleDate} ${contractNo}`;

/** What is stored; nothing when it cannot be read, or is not a list of ours. */
export function readList(userId: string): readonly string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(storeOf(userId)) ?? '[]');
    return Array.isArray(stored) ? stored.filter((k) => typeof k === 'string') : [];
  } catch {
    return [];
  }
}

export function useMyList(userId: string) {
  const [list, setList] = useState(() => readList(userId));
  return {
    has: (parcel: Named) => list.includes(keyOf(parcel)),
    /** Puts a parcel on the list, or takes it off; false when the browser would not store it. */
    toggle(parcel: Named): boolean {
      const key = keyOf(parcel);
      // Read again: another tab may have changed it.
      const others = readList(userId).filter((k) => k !== key);
      const next = list.includes(key) ? others : [...others, key];
      try {
        localStorage.setItem(storeOf(userId), JSON.stringify(next));
      } catch {
        return false;
      }
      setList(next);
      return true;
    },
  };
}
