import { useEffect, useSyncExternalStore } from 'react';

import type { AccessControl } from './auth/access';
import { Gate } from './auth/Gate';
import { Pages } from './Pages';

/** The console: the account check first, its pages only once it lets the person in. */
export function App({
  control,
  mapboxToken,
}: {
  control: AccessControl;
  mapboxToken?: string | null;
}) {
  const access = useSyncExternalStore(control.subscribe, control.getSnapshot);
  useEffect(() => control.start(), [control]);

  if (access.kind !== 'ready')
    return (
      <Gate
        kind={access.kind}
        onRetry={() => {
          void control.check();
        }}
        onSignOut={() => {
          void control.signOut();
        }}
      />
    );
  return (
    <Pages
      key={access.me.id}
      me={access.me}
      onSignOut={() => {
        void control.signOut();
      }}
      {...(mapboxToken === undefined ? {} : { mapboxToken })}
    />
  );
}
