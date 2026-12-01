/**
 * Manage access (ADR-063), the admin's alone: invite by name and Google address, see who has
 * signed in, remove access, and, once someone is removed, delete the progress saved to their
 * account. The server rules enforce all of it; this page only asks.
 */
import { useEffect } from 'react';
import { go, href } from '../app/router';
import { useAccount } from './context';

export function AdminPage() {
  const account = useAccount();
  useEffect(() => {
    if (account && !account.admin) go('today');
  }, [account]);
  if (!account?.admin) return null;
  return (
    <div className="page" data-testid="admin">
      <a className="back" href={href('account')}>Account</a>
      <h1>Admin</h1>
    </div>
  );
}
