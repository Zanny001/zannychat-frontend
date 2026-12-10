import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Linking } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { listMyStaffInvitations, acceptMyStaffInvitation, declineMyStaffInvitation } from '../services/staffInvitations';

export default function CrownAccessInvitations() {
  const { colors, spacing, typography } = useTheme();
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [passwords, setPasswords] = useState({});
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [portalReady, setPortalReady] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setInvitations(await listMyStaffInvitations());
    } catch (cause) {
      setError(cause?.message || 'Invitations could not be loaded. Try refreshing.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  async function respond(invitation, action) {
    setBusyId(invitation.id);
    setError('');
    setNotice('');
    try {
      if (action === 'accept') {
        const password = String(passwords[invitation.id] || '');
        if (password.length < 16) {
          setError('Create a separate administrator password with at least 16 characters.');
          return;
        }
        await acceptMyStaffInvitation(invitation.id, password);
        setPasswords((current) => ({ ...current, [invitation.id]: '' }));
        setPortalReady(true);
        setNotice('Crown Access accepted. Your independent administrator credentials are ready. Open the ZannyChat Admin portal below and sign in with your invited email and the separate password you just created.');
      } else {
        await declineMyStaffInvitation(invitation.id);
        setNotice('Invitation declined. It can no longer be accepted.');
      }
      await refresh();
    } catch (cause) {
      setError(cause?.message || 'Your response could not be saved. Please retry.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: spacing.md, gap: spacing.md, backgroundColor: colors.surface }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
        <View style={{ width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border }}>
          <Ionicons name="shield-checkmark" size={22} color={colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[typography.caption, { color: colors.primary, fontWeight: '900', letterSpacing: 1.1 }]}>CROWN ACCESS</Text>
          <Text style={[typography.heading, { color: colors.textPrimary, fontSize: 19 }]}>Staff invitations</Text>
        </View>
        <TouchableOpacity onPress={refresh} disabled={loading} accessibilityRole="button" accessibilityLabel="Refresh staff invitations" style={{ minWidth: 42, minHeight: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border, borderRadius: 13 }}>
          <Ionicons name="refresh-outline" size={19} color={colors.primary} />
        </TouchableOpacity>
      </View>
      <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 20 }]}>Private invitations to join the ZannyChat operations team appear here. Review the role and reason before responding.</Text>
      {loading ? <Text style={[typography.caption, { color: colors.textSecondary }]}>Checking for invitations…</Text> : null}
      {error ? <Text accessibilityRole="alert" style={[typography.caption, { color: colors.warning, lineHeight: 20 }]}>{error}</Text> : null}
      {notice ? <Text accessibilityRole="status" style={[typography.caption, { color: colors.primary, lineHeight: 20 }]}>{notice}</Text> : null}

      {portalReady ? (
        <View style={{ borderWidth: 1, borderColor: colors.primary, borderRadius: 16, padding: spacing.md, gap: spacing.sm, backgroundColor: colors.background }}>
          <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Your administrator workspace is ready</Text>
          <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 19 }]}>Continue to the secure ZannyChat Admin sign-in page. Your normal chat password is not used here.</Text>
          <Text style={[typography.caption, { color: colors.primary, fontWeight: '700' }]}>zannychat-admin.vercel.app/sign-in</Text>
          <TouchableOpacity onPress={() => Linking.openURL('https://zannychat-admin.vercel.app/sign-in').catch(() => setError('Could not open the admin portal. Enter the address above in your browser.'))} accessibilityRole="link" style={{ minHeight: 48, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: spacing.sm }}>
            <Ionicons name="open-outline" size={18} color="#FFFFFF" />
            <Text style={[typography.bodyStrong, { color: '#FFFFFF' }]}>Open ZannyChat Admin</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {!loading && invitations.length === 0 && !error ? (
        <View style={{ alignItems: 'center', paddingVertical: spacing.md, gap: spacing.xs }}>
          <Ionicons name="shield-checkmark-outline" size={26} color={colors.textSecondary} />
          <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>You’re all caught up</Text>
          <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center' }]}>No pending Crown Access invitations.</Text>
        </View>
      ) : null}
      {invitations.map((invite) => (
        <View key={invite.id} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: spacing.md, gap: spacing.sm, backgroundColor: colors.background }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary, flex: 1 }]}>You’re invited to Crown Access</Text>
            <Text style={[typography.caption, { color: colors.primary, fontWeight: '800' }]}>PRIVATE</Text>
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>Role: {String(invite.role_key || '').replace(/_/g, ' ')}</Text>
          <Text style={[typography.caption, { color: colors.textPrimary, lineHeight: 20 }]}>Reason: {invite.reason || 'Platform operations responsibilities.'}</Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>Expires: {invite.expires_at ? new Date(invite.expires_at).toLocaleString() : 'Within 48 hours'}</Text>
          <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 19 }]}>Accepting creates a separate administrator password. Your normal ZannyChat password will not be changed.</Text>
          <TextInput
            value={passwords[invite.id] || ''}
            onChangeText={(value) => setPasswords((current) => ({ ...current, [invite.id]: value }))}
            placeholder="New independent admin password (16+ characters)"
            placeholderTextColor={colors.textSecondary}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="newPassword"
            maxLength={256}
            accessibilityLabel="New independent administrator password"
            style={[typography.body, { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: spacing.md, color: colors.textPrimary, backgroundColor: colors.surface }]}
          />
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            <TouchableOpacity onPress={() => respond(invite, 'accept')} disabled={busyId === invite.id} accessibilityRole="button" style={{ flex: 1, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: colors.primary, opacity: busyId === invite.id ? 0.6 : 1 }}>
              <Text style={[typography.bodyStrong, { color: '#FFFFFF' }]}>{busyId === invite.id ? 'Please wait…' : 'Accept invitation'}</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => respond(invite, 'decline')} disabled={busyId === invite.id} accessibilityRole="button" style={{ minWidth: 92, minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: colors.border, paddingHorizontal: spacing.sm }}>
              <Text style={[typography.bodyStrong, { color: colors.textSecondary }]}>Decline</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </View>
  );
}
