import type { MeOrganization } from './useMe';

/** A signed-in, active member's session, as the pages that show records need it. */
export interface DirectorySession {
  token: string;
  organization: MeOrganization;
  /** The signed-in person's user id, when known. */
  userId?: string;
}
