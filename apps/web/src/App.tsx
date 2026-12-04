import { useState, type ReactNode } from 'react';

import type { Account } from './auth/AuthGate';
import { ChoosePassword, YourName } from './auth/FirstSignIn';
import { notePasswordChanged } from './auth/passwordNotice';
import { AppShell, type NavSection } from './components/AppShell';
import { FullPageMap } from './components/FullPageMap';
import { Link, matchRoute, usePath, type Route } from './lib/router';
import type { DirectorySession } from './lib/session';
import { useApiHealth } from './lib/useApiHealth';
import { confirms, useMe } from './lib/useMe';
import { useLightOnly } from './lib/theme';
import { HomePage } from './pages/HomePage';
import { TeamPage } from './pages/TeamPage';

function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-card border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
      {children}
    </p>
  );
}

/** The menu entry a page belongs to. */
function section(route: Route): NavSection | null {
  switch (route.page) {
    case 'home':
      return 'home';
    case 'team':
      return 'team';
    case 'map':
      return 'map';
    case 'not-found':
      return null;
  }
}

export function App({ account }: { account?: Account }) {
  const health = useApiHealth();
  const [meVersion, setMeVersion] = useState(0);
  const me = useMe(account?.accessToken ?? null, meVersion);
  const route = matchRoute(usePath());
  // The oil and gas map is light only for now (the owner, 2026-11-20).
  useLightOnly(route.page === 'map');
  const organization = me.status === 'ok' ? (me.organizations[0] ?? null) : undefined;
  const userId = me.status === 'ok' ? (me.id ?? undefined) : undefined;

  // Pages with the organization's records need a signed-in, active member.
  function member(
    render: (session: DirectorySession) => ReactNode,
    signedOut = 'Sign in to see the map.',
  ): ReactNode {
    if (!account) return <Notice>{signedOut}</Notice>;
    if (me.status === 'error')
      return <Notice>The records appear once the server confirms your session.</Notice>;
    if (organization === undefined) return <Notice>Loading…</Notice>;
    if (organization === null) {
      return <Notice>You don’t have access yet. Ask an admin to add you on the Team page.</Notice>;
    }
    return render({
      token: account.accessToken,
      organization,
      ...(userId !== undefined && { userId }),
    });
  }

  // After a first sign-in: the person's own password, then their name, before the app.
  if (account && me.status === 'ok' && me.mustChangePassword) {
    return (
      <ChoosePassword
        token={account.accessToken}
        // Supabase signs the person out when the password is set; they sign in again with it.
        onDone={() => {
          notePasswordChanged();
          account.signOut();
        }}
        onSignOut={account.signOut}
      />
    );
  }
  if (account?.saveName && me.status === 'ok' && me.nameMissing) {
    return (
      <YourName
        saveName={account.saveName}
        onDone={() => {
          setMeVersion((current) => current + 1);
        }}
        onSignOut={account.signOut}
      />
    );
  }

  const page =
    // The map in the app frame (F-427, F-444): the map filling the page's panel.
    route.page === 'map' ? (
      member((session) => <FullPageMap session={session} />)
    ) : route.page === 'home' ? (
      member(() => <HomePage />)
    ) : route.page === 'team' ? (
      member((session) => <TeamPage session={session} />, 'Sign in to see the team.')
    ) : (
      <Notice>
        This page does not exist.{' '}
        <Link href="/" className="font-medium text-foreground underline underline-offset-4">
          Go to the home page
        </Link>
        .
      </Notice>
    );

  return (
    <AppShell
      current={section(route)}
      fullBleed={route.page === 'map'}
      health={health}
      {...(account && {
        user: {
          name: me.status === 'ok' ? me.name : null,
          check: me.status,
          onSignOut: account.signOut,
          token: account.accessToken,
          // The person's company (F-444), only as the server confirmed it for this session.
          company: confirms(me, account.accessToken, meVersion)
            ? (me.organizations[0]?.name ?? null)
            : null,
        },
      })}
    >
      {page}
    </AppShell>
  );
}
