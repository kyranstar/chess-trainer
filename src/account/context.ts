/**
 * Who is using the app, for screens that greet or show the account (ADR-063, ADR-066).
 * Null in local mode (a build without accounts). A guest (nobody signed in) has `guest` true,
 * no name and no address; everything else in the app is the same for them.
 */
import { createContext, useContext } from 'react';
import type { AccountService } from './types';

export interface AccountInfo {
  uid: string;
  email: string;
  name: string;
  admin: boolean;
  guest: boolean;
  service: AccountService;
}

export const AccountContext = createContext<AccountInfo | null>(null);
export function useAccount(): AccountInfo | null {
  return useContext(AccountContext);
}
