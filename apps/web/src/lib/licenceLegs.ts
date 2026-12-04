import { useEffect, useState } from 'react';

import { apiJson } from './api';
import type { St37MapWell } from './st37Map';

/**
 * Every leg loaded under one licence (F-451), read from the server for the well's panel: its
 * production total and royalty estimate add up the whole well, which the map's answers, each for
 * one area, cannot promise.
 */
export interface LicenceLegs {
  licence: string;
  /** More legs than the answer holds: the list is not the whole well. */
  truncated: boolean;
  legs: St37MapWell[];
}

/**
 * The licence's legs: null while they load (or with no licence), 'failed' when they could not be
 * read. Asked again for each licence and each panel, never kept: a new load shows at once.
 */
export function useLicenceLegs(
  member: { organizationId: string; token: string } | undefined,
  licence: string | null,
): LicenceLegs | null | 'failed' {
  const organizationId = member?.organizationId ?? null;
  const token = member?.token ?? null;
  const key = organizationId && licence ? `${organizationId}|${licence}` : null;
  const [state, setState] = useState<{ key: string; value: LicenceLegs | 'failed' } | null>(null);
  useEffect(() => {
    if (key === null || organizationId === null || token === null || licence === null) return;
    const controller = new AbortController();
    apiJson<LicenceLegs>(
      `/petroleum/st37/licence?${new URLSearchParams({ organization_id: organizationId, licence }).toString()}`,
      token,
      { signal: controller.signal },
    )
      .then((value) => {
        // Only an answer about this licence, every leg of it, is used.
        const whole =
          value.licence === licence &&
          Array.isArray(value.legs) &&
          value.legs.every((leg) => leg.licenceNumber === licence);
        setState({ key, value: whole ? value : 'failed' });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ key, value: 'failed' });
      });
    return () => {
      controller.abort();
    };
  }, [key, organizationId, token, licence]);
  return key !== null && state?.key === key ? state.value : null;
}
