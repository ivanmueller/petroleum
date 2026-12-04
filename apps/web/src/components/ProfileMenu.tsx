import { ChevronDown, CircleUserRound, FlaskConical, Keyboard, LogOut, Moon } from 'lucide-react';

import { useDemoData } from '../lib/demo';
import { useLetterKeys } from '../lib/letterKeys';
import { useTheme } from '../lib/theme';
import { cn } from '../lib/utils';
import type { MeState } from '../lib/useMe';
import { Button } from './ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSwitchItem,
  DropdownMenuTrigger,
} from './ui/dropdown-menu';

export interface ProfileUser {
  /** First name and last initial from the API's /me, e.g. "Ivan M."; null when not set. */
  name: string | null;
  check: MeState['status'];
  onSignOut: () => void;
  /** The signed-in person's token, for their own settings. */
  token?: string;
}

/** "Ivan M." gives "IM"; a single name its first letter; none gives null. */
export function initials(name: string | null): string | null {
  if (!name) return null;
  const letters = name
    .split(/\s+/)
    .map((part) => Array.from(part)[0] ?? '')
    .filter((letter) => /\p{L}/u.test(letter))
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return letters || null;
}

/**
 * The person's menu at the right of the top bar (F-444, the owner's choice: the picture, the name
 * and the company, as in direction B; the company comes in its own change, F-444's record, part
 * 6): opens who is signed in, the Demo data and Dark mode switches, and sign-out. Until people
 * have pictures, their initials stand in. The Single-key shortcuts switch turns off the frame's
 * keys of one character (F-444-R1-02). On a phone only the picture shows.
 */
export function ProfileMenu({
  name,
  check,
  onSignOut,
  showName = false,
}: ProfileUser & {
  /** Beside the picture, the name: the top bar of a wide screen. */
  showName?: boolean;
}) {
  const [theme, setTheme] = useTheme();
  const [demo, setDemo] = useDemoData();
  const [letters, setLetters] = useLetterKeys();
  const problem = check === 'error';
  const mark = initials(name);
  // Spoken as shown: the name on screen is in the button's name.
  const label = [
    `Account${problem ? ': session not confirmed' : ''}`,
    ...(showName && name ? [name] : []),
  ].join(', ');
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            aria-label={label}
            className={cn('relative h-9 gap-2 px-1 text-left font-normal', showName && 'pr-2')}
          >
            <span
              aria-hidden="true"
              className="relative flex size-7 shrink-0 items-center justify-center rounded-full bg-muted text-2xs font-semibold text-foreground"
            >
              {mark ?? <CircleUserRound className="size-4" />}
              {problem && (
                <span className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-danger ring-2 ring-page" />
              )}
            </span>
            {showName && name && (
              <span className="max-w-44 truncate text-dense font-medium">{name}</span>
            )}
            {showName && <ChevronDown aria-hidden="true" className="text-muted-foreground" />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64">
          <div className="px-2 py-1.5">
            {/* A session problem is explained in the page itself (AppShell), not only here. */}
            {name ? (
              <p className="text-sm">
                <span className="block text-xs text-muted-foreground">Signed in as</span>{' '}
                <span className="block font-medium">{name}</span>
              </p>
            ) : (
              <p className="text-sm">
                <span className="block font-medium">Signed in</span>
              </p>
            )}
          </div>
          <DropdownMenuSeparator />
          <DropdownMenuSwitchItem
            checked={demo}
            onSelect={() => {
              setDemo(!demo);
            }}
          >
            <FlaskConical aria-hidden="true" />
            Demo data
          </DropdownMenuSwitchItem>
          <DropdownMenuSwitchItem
            checked={theme === 'dark'}
            onSelect={() => {
              setTheme(theme === 'dark' ? 'light' : 'dark');
            }}
          >
            <Moon aria-hidden="true" />
            Dark mode
          </DropdownMenuSwitchItem>
          {/* WCAG 2.1.4: the keys of one character can be turned off (F-444-R1-02). */}
          <DropdownMenuSwitchItem
            checked={letters}
            onSelect={() => {
              setLetters(!letters);
            }}
          >
            <Keyboard aria-hidden="true" />
            Single-key shortcuts
          </DropdownMenuSwitchItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={onSignOut}>
            <LogOut aria-hidden="true" />
            Sign out
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
