import { describe, expect, it } from 'vitest';

import { cn } from './utils';

describe('cn', () => {
  it('lets a later class override the design system’s named sizes', () => {
    expect(cn('rounded-card', 'rounded-full')).toBe('rounded-full');
    expect(cn('w-sidebar', 'w-64')).toBe('w-64');
    expect(cn('max-w-content', 'max-w-sm')).toBe('max-w-sm');
  });

  it('keeps text colour and font size apart', () => {
    expect(cn('text-sm text-muted-foreground', 'text-danger')).toBe('text-sm text-danger');
    expect(cn('text-xs text-foreground', 'text-lg')).toBe('text-foreground text-lg');
  });

  it('reads the dense step as a font size (F-436)', () => {
    expect(cn('text-dense', 'text-primary-foreground')).toBe('text-dense text-primary-foreground');
    expect(cn('text-dense text-foreground', 'text-xs')).toBe('text-foreground text-xs');
    expect(cn('rounded-card', 'rounded-floating')).toBe('rounded-floating');
  });
});
