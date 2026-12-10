import { backendFetch, BACKEND_ENABLED } from './backendClient';
import { supabase, SUPABASE_ENABLED } from './supabaseClient';

export async function listMyStaffInvitations() {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED || !supabase) throw new Error('Sign in to a connected ZannyChat account to view staff invitations.');
  const result = await backendFetch('/admin-auth/invitations/mine', { method: 'GET' });
  return Array.isArray(result?.invitations) ? result.invitations : [];
}

export async function declineMyStaffInvitation(inviteId) {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED || !supabase) throw new Error('Staff invitations require a connected account.');
  return backendFetch('/admin-auth/invitations/decline', {
    method: 'POST',
    body: JSON.stringify({ inviteId }),
  });
}

export async function acceptMyStaffInvitation(inviteId, password) {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED || !supabase) throw new Error('Staff invitations require a connected account.');
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const accessToken = data?.session?.access_token;
  if (!accessToken) throw new Error('Your session has expired. Sign in again to accept this invitation.');
  return backendFetch('/admin-auth/invitations/accept', {
    method: 'POST',
    body: JSON.stringify({ inviteId, accessToken, password }),
  });
}
