import { backendFetch, BACKEND_ENABLED } from './backendClient';
import { supabase, SUPABASE_ENABLED } from './supabaseClient';

export async function listMyStaffInvitations() {
  if (!BACKEND_ENABLED || !SUPABASE_ENABLED || !supabase) return [];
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
  const response = await fetch((process.env.EXPO_PUBLIC_BACKEND_URL || '').replace(/\/$/, '') + '/admin-auth/invitations/accept', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ inviteId, accessToken, password }),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'The staff invitation could not be accepted.');
  return payload;
}
