import { useEffect, useMemo, useSyncExternalStore } from 'react';

import { activityFromWorker } from './api/activity';
import { aroundFromWorker } from './api/around';
import { landSalesFromWorker } from './api/landSales';
import { sitesFromWorker } from './api/sites';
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
  const askSales = useMemo(() => landSalesFromWorker(control.accessToken), [control]);
  const askActivity = useMemo(() => activityFromWorker(control.accessToken), [control]);
  const askSites = useMemo(() => sitesFromWorker(control.accessToken), [control]);
  const askAround = useMemo(() => aroundFromWorker(control.accessToken), [control]);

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
      askSales={askSales}
      askActivity={askActivity}
      askSites={askSites}
      askAround={askAround}
      onSignOut={() => {
        void control.signOut();
      }}
      {...(mapboxToken === undefined ? {} : { mapboxToken })}
    />
  );
}
