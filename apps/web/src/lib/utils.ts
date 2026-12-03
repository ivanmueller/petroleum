import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Teaches tailwind-merge the design system's named sizes (styles/tokens/scales.css), so a
// later `rounded-full` or `w-64` replaces `rounded-card` or `w-sidebar` instead of both applying.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      radius: ['control', 'inset', 'badge', 'card', 'popover', 'floating', 'dialog'],
      spacing: ['sidebar', 'rail', 'topbar', 'layers'],
      container: ['content'],
      // The 13 px step of F-436, so `text-dense` is read as a size, not a colour.
      text: ['2xs', 'dense'],
      shadow: ['selected'],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
