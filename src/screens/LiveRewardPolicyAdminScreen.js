import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import {
  getLiveCreatorRewardRules,
  createLiveCreatorRewardRule,
  activateLiveCreatorRewardRule,
  getLiveCreatorRewardTiers,
  getLiveCreatorRewardTierAudit,
  setLiveCreatorRewardTier,
} from '../services/liveEconomyService';

const tierOptions = [
  { key: 'standard', label: 'Standard', share: '75%', bps: 7500 },
  { key: 'high_performing', label: 'Verified high-performing', share: '77%', bps: 7700 },
  { key: 'elite', label: 'Elite', share: '80%', bps: 8000 },
];
const tierLabel = (key) => tierOptions.find((tier) => tier.key === key)?.label || 'Standard';

function money(minor) {
  const value = Number(minor);
  return Number.isSafeInteger(value) ? '₦' + (value / 100).toLocaleString('en-NG', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '—';
}
function validUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(value || '').trim());
}

export default function LiveRewardPolicyAdminScreen({ navigation }) {
  const { colors, spacing, typography, layout } = useTheme();
  const [rules, setRules] = useState([]);
  const [rulesAvailable, setRulesAvailable] = useState(false);
  const [tiersAvailable, setTiersAvailable] = useState(false);
  const [auditAvailable, setAuditAvailable] = useState(false);
  const [activationReady, setActivationReady] = useState(false);
  const [activationBlockReason, setActivationBlockReason] = useState('Settlement readiness has not been verified.');
  const [assignments, setAssignments] = useState([]);
  const [audit, setAudit] = useState([]);
  const [clearance, setClearance] = useState('');
  const [minimum, setMinimum] = useState('');
  const [creatorId, setCreatorId] = useState('');
  const [tierKey, setTierKey] = useState('high_performing');
  const [reason, setReason] = useState('');
  const [evidenceReference, setEvidenceReference] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    const [rulesResult, tiersResult, auditResult] = await Promise.allSettled([
      getLiveCreatorRewardRules(),
      getLiveCreatorRewardTiers(),
      getLiveCreatorRewardTierAudit(),
    ]);
    if (rulesResult.status === 'fulfilled') {
      setRulesAvailable(true);
      setRules(Array.isArray(rulesResult.value?.rules) ? rulesResult.value.rules : []);
      setActivationReady(rulesResult.value?.activationReady === true);
      setActivationBlockReason(rulesResult.value?.activationBlockReason || 'Provider settlement deductions, applicable tax treatment and refund/chargeback reconciliation must be verified before activation.');
    } else { setRulesAvailable(false); setActivationReady(false); setActivationBlockReason('Reward policy readiness could not be verified.'); }
    if (tiersResult.status === 'fulfilled') { setTiersAvailable(true); setAssignments(Array.isArray(tiersResult.value?.assignments) ? tiersResult.value.assignments : []); } else setTiersAvailable(false);
    if (auditResult.status === 'fulfilled') { setAuditAvailable(true); setAudit(Array.isArray(auditResult.value?.audit) ? auditResult.value.audit : []); } else setAuditAvailable(false);
    const failed = [rulesResult, tiersResult, auditResult].find((item) => item.status === 'rejected');
    if (failed) setError(failed.reason?.message || 'Creator reward policy data could not be loaded.');
    setLoading(false);
  }, []);
  useFocusEffect(useCallback(() => { load(); return undefined; }, [load]));

  const createDraft = async () => {
    const clearanceHours = Number(clearance);
    const minimumMinor = Math.round(Number(minimum) * 100);
    if (!/^\d+$/.test(clearance) || !Number.isInteger(clearanceHours) || clearanceHours < 0 || clearanceHours > 720
        || !/^\d+(\.\d{1,2})?$/.test(minimum) || !Number.isSafeInteger(minimumMinor) || minimumMinor <= 0) {
      setError('Enter an approved clearance period (0–720 hours) and minimum withdrawal in NGN.'); return;
    }
    setSaving(true); setError(''); setNotice('');
    try {
      await createLiveCreatorRewardRule({ creatorShareBps: 7500, clearanceHours, minimumWithdrawalMinor: minimumMinor });
      setClearance(''); setMinimum('');
      setNotice('Inactive 75% standard reward policy draft created. It does not affect creator earnings until explicitly activated.');
      await load();
    } catch (e) { setError(e?.message || 'Could not create the reward policy draft.'); }
    finally { setSaving(false); }
  };

  const assignTier = async () => {
    const normalizedCreatorId = creatorId.trim();
    const normalizedReason = reason.trim();
    const normalizedEvidence = evidenceReference.trim();
    const premium = tierKey !== 'standard';
    if (!validUuid(normalizedCreatorId) || normalizedReason.length < 10 || normalizedReason.length > 500
        || (premium && (!/^[A-Za-z0-9._:/-]{3,120}$/.test(normalizedEvidence)))) {
      setError('Enter a valid creator UUID, a review reason of at least 10 characters, and an internal evidence reference for verified tiers.'); return;
    }
    setSaving(true); setError(''); setNotice('');
    try {
      await setLiveCreatorRewardTier(normalizedCreatorId, {
        tierKey,
        reason: normalizedReason,
        evidenceReference: normalizedEvidence || null,
      });
      setCreatorId(''); setReason(''); setEvidenceReference('');
      setNotice(tierKey === 'standard'
        ? 'Creator returned to the 75% standard tier. The change is recorded in the audit trail.'
        : tierKey === 'elite'
          ? 'Creator assigned to the 80% elite tier. The change is recorded in the audit trail.'
          : 'Creator assigned to the 77% verified high-performing tier. The change is recorded in the audit trail.');
      await load();
    } catch (e) { setError(e?.message || 'Could not update the creator tier.'); }
    finally { setSaving(false); }
  };

  const activate = (rule) => {
    if (!activationReady) { setError(activationBlockReason); return; }
    Alert.alert(
    'Activate 75% standard creator policy?',
    'This activates the standard creator share for new eligible purchased-Sparks gifts. Verified high-performing and elite creators receive their separately audited 77% or 80% share. Existing earnings keep their recorded rate. Withdrawals remain separately gated.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Activate standard policy', style: 'destructive', onPress: async () => {
      setSaving(true); setError(''); setNotice('');
      try { await activateLiveCreatorRewardRule(rule.id); setNotice('75% standard creator policy activated and recorded in the audit log.'); await load(); }
      catch (e) { setError(e?.message || 'Could not activate the reward policy.'); }
      finally { setSaving(false); }
    } }],
  );
  };

  const field = { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingHorizontal: 13, color: colors.textPrimary, backgroundColor: colors.surface };
  const card = { borderRadius: 16, borderWidth: 1, borderColor: colors.border, padding: 14, backgroundColor: colors.surface, gap: 9 };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg || 18, gap: 14, maxWidth: layout?.maxContentWidth || 760, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Go back" onPress={() => navigation.goBack()} style={{ width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}><Ionicons name="arrow-back" size={20} color={colors.textPrimary} /></TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.textPrimary, fontSize: 21, fontWeight: '900' }}>Creator reward policies</Text>
            <Text style={[typography.caption, { color: colors.textSecondary }]}>Restricted financial configuration · NGN</Text>
          </View>
          <TouchableOpacity onPress={load} accessibilityRole="button" accessibilityLabel="Refresh creator reward policies" style={{ width: 40, height: 40, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}><Ionicons name="refresh" size={18} color={colors.primary} /></TouchableOpacity>
        </View>

        <View style={[card, { borderColor: colors.primary }]}>
          <Text style={{ color: colors.textPrimary, fontWeight: '900', fontSize: 16 }}>Creator-first revenue share</Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>All rates apply to eligible net provider proceeds from purchased Sparks spent on gifts. Each new earnings entry permanently records the rate and tier used for that gift.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {tierOptions.map((tier) => (
              <View key={tier.key} style={{ flex: 1, borderRadius: 12, borderWidth: 1, borderColor: colors.border, padding: 10, backgroundColor: colors.background }}>
                <Text style={{ color: colors.primary, fontSize: 22, fontWeight: '900' }}>{tier.share}</Text>
                <Text style={{ color: colors.textPrimary, fontWeight: '800', fontSize: 10 }}>{tier.label}</Text>
              </View>
            ))}
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>Premium tiers are manually verified by an authorized LIVE economy administrator. No numerical qualification thresholds are assumed. PK score points remain separate from cash earnings.</Text>
        </View>

        <View style={card}>
          <Text style={{ color: colors.textPrimary, fontWeight: '900', fontSize: 16 }}>Create the standard policy draft</Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>The standard creator share is fixed at 75%. Enter only the remaining approved commercial terms. The draft stays inactive until deliberately activated.</Text>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Standard creator share</Text>
          <View style={{ minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, paddingHorizontal: 13, justifyContent: 'center' }}>
            <Text style={{ color: colors.textPrimary, fontWeight: '900', fontSize: 18 }}>75% creator · 25% platform</Text>
          </View>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Earnings clearance (hours)</Text>
          <TextInput value={clearance} onChangeText={setClearance} keyboardType="number-pad" placeholder="Approved clearance hours" placeholderTextColor={colors.textSecondary} accessibilityLabel="Earnings clearance hours" style={field} />
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Minimum withdrawal (NGN)</Text>
          <TextInput value={minimum} onChangeText={setMinimum} keyboardType="decimal-pad" placeholder="Approved NGN minimum" placeholderTextColor={colors.textSecondary} accessibilityLabel="Minimum withdrawal in naira" style={field} />
          <TouchableOpacity disabled={saving} onPress={createDraft} accessibilityRole="button" accessibilityLabel="Create inactive 75 percent creator reward policy draft" style={{ minHeight: 48, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: saving ? 0.55 : 1 }}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontWeight: '900' }}>Save inactive 75% draft</Text>}
          </TouchableOpacity>
        </View>

        <View style={card}>
          <Text style={{ color: colors.textPrimary, fontWeight: '900', fontSize: 16 }}>Verify and assign a creator tier</Text>
          <Text style={[typography.caption, { color: colors.textSecondary }]}>Use the creator's Supabase Auth UUID. Premium tiers require a documented staff review reason and an internal evidence reference (case or review ID, not identity documents).</Text>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Creator account UUID</Text>
          <TextInput value={creatorId} onChangeText={setCreatorId} autoCapitalize="none" autoCorrect={false} placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" placeholderTextColor={colors.textSecondary} accessibilityLabel="Creator account UUID" style={field} />
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Creator tier</Text>
          <View style={{ flexDirection: 'row', gap: 7 }}>
            {tierOptions.map((tier) => (
              <TouchableOpacity key={tier.key} onPress={() => setTierKey(tier.key)} accessibilityRole="button" accessibilityLabel={tier.label + " creator share " + tier.share} accessibilityState={{ selected: tierKey === tier.key }} style={{ flex: 1, minHeight: 43, paddingHorizontal: 5, borderRadius: 11, borderWidth: 1, borderColor: tierKey === tier.key ? colors.primary : colors.border, backgroundColor: tierKey === tier.key ? colors.primary + '18' : colors.background, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: tierKey === tier.key ? colors.primary : colors.textSecondary, fontSize: 10, fontWeight: '900' }}>{tier.label}</Text>
                <Text style={{ color: tierKey === tier.key ? colors.primary : colors.textSecondary, fontSize: 10 }}>{tier.share}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Review reason</Text>
          <TextInput value={reason} onChangeText={setReason} multiline numberOfLines={3} placeholder="Record why this tier is approved (10–500 characters)" placeholderTextColor={colors.textSecondary} accessibilityLabel="Creator tier review reason" style={[field, { minHeight: 84, paddingTop: 12, textAlignVertical: 'top' }]} />
          <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Internal evidence reference {tierKey === 'standard' ? '(optional)' : '(required)'}</Text>
          <TextInput value={evidenceReference} onChangeText={setEvidenceReference} autoCapitalize="none" autoCorrect={false} placeholder="e.g. CREATOR-REVIEW-2026-014" placeholderTextColor={colors.textSecondary} accessibilityLabel="Internal evidence reference" style={field} />
          <TouchableOpacity disabled={saving} onPress={assignTier} accessibilityRole="button" accessibilityLabel="Save creator reward tier assignment" style={{ minHeight: 48, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: saving ? 0.55 : 1 }}>
            {saving ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: '#FFFFFF', fontWeight: '900' }}>{tierKey === 'standard' ? 'Reset to 75% standard' : 'Confirm verified tier assignment'}</Text>}
          </TouchableOpacity>
        </View>

        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '900' }}>Current premium assignments</Text>
          {loading ? <ActivityIndicator color={colors.primary} /> : !tiersAvailable ? <Text style={{ color: colors.textSecondary }}>Tier assignment service is unavailable. No creator tier is assumed.</Text> : assignments.length === 0 ? <Text style={{ color: colors.textSecondary }}>No creators are currently assigned to a premium tier. All creators default to the 75% standard rate once the standard rule is activated.</Text> : assignments.map((assignment) => (
            <View key={assignment.creator_id} style={[card, { padding: 12 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '900', flex: 1 }}>{tierLabel(assignment.tier_key)}</Text>
                <Text style={{ color: colors.primary, fontWeight: '900' }}>{(Number(assignment.creator_share_bps) / 100).toFixed(2)}%</Text>
              </View>
              <Text selectable style={[typography.caption, { color: colors.textSecondary }]}>{assignment.creator_id}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>{assignment.reason}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Evidence: {assignment.evidence_reference}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Updated: {assignment.updated_at ? new Date(assignment.updated_at).toLocaleString() : '—'}</Text>
            </View>
          ))}
        </View>

        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '900' }}>Tier audit trail</Text>
          {loading ? <ActivityIndicator color={colors.primary} /> : !auditAvailable ? <Text style={{ color: colors.textSecondary }}>Tier audit service is unavailable. No empty-history claim is made.</Text> : audit.length === 0 ? <Text style={{ color: colors.textSecondary }}>No creator tier changes have been recorded.</Text> : audit.slice(0, 20).map((item) => (
            <View key={item.id} style={[card, { padding: 12 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '900', flex: 1 }}>{item.action === 'reset' ? 'Returned to standard' : 'Tier assigned'} · {tierLabel(item.new_tier_key)}</Text>
                <Text style={{ color: colors.primary, fontWeight: '900' }}>{(Number(item.creator_share_bps) / 100).toFixed(2)}%</Text>
              </View>
              <Text selectable style={[typography.caption, { color: colors.textSecondary }]}>Creator: {item.creator_id}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Reason: {item.reason}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Admin: {item.admin_id}</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>{item.created_at ? new Date(item.created_at).toLocaleString() : '—'}</Text>
            </View>
          ))}
        </View>

        <View style={{ gap: 10 }}>
          <Text style={{ color: colors.textPrimary, fontSize: 17, fontWeight: '900' }}>Standard policy history</Text>
          {loading ? <ActivityIndicator color={colors.primary} /> : !rulesAvailable ? <Text style={{ color: colors.textSecondary }}>Policy service is unavailable. No active or inactive state is assumed.</Text> : rules.length === 0 ? <Text style={{ color: colors.textSecondary }}>No standard reward policy has been configured. Earnings remain disabled.</Text> : rules.map((rule) => (
            <View key={rule.id} style={{ borderRadius: 15, borderWidth: 1, borderColor: rule.is_active ? colors.primary : colors.border, backgroundColor: colors.surface, padding: 14, gap: 6 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '900' }}>75% creator · 25% platform</Text>
                <Text style={{ color: rule.is_active ? colors.primary : colors.textSecondary, fontWeight: '900', fontSize: 12 }}>{rule.is_active ? 'ACTIVE' : 'INACTIVE DRAFT'}</Text>
              </View>
              <Text style={{ color: colors.textSecondary }}>Clearance: {rule.clearance_hours} hours</Text>
              <Text style={{ color: colors.textSecondary }}>Minimum withdrawal: {money(rule.minimum_withdrawal_minor)}</Text>
              <Text style={{ color: colors.textSecondary, fontSize: 11 }}>Created: {rule.created_at ? new Date(rule.created_at).toLocaleString() : '—'}</Text>
              {!rule.is_active ? <TouchableOpacity disabled={saving || !activationReady} onPress={() => activate(rule)} accessibilityRole="button" accessibilityLabel="Activate the 75 percent standard creator reward policy" style={{ minHeight: 44, marginTop: 5, borderRadius: 12, borderWidth: 1, borderColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.primary, fontWeight: '900' }}>{activationReady ? 'Review and activate standard policy' : 'Activation blocked · settlement verification required'}</Text></TouchableOpacity> : null}
            </View>
          ))}
        </View>
        {error ? <Text accessibilityRole="alert" style={{ color: colors.danger || '#D65A72' }}>{error}</Text> : null}
        {notice ? <Text accessibilityRole="status" style={{ color: colors.success || colors.primary }}>{notice}</Text> : null}
        <Text style={[typography.caption, { color: colors.textSecondary }]}>{activationReady ? 'Settlement readiness has been verified by the backend.' : activationBlockReason}</Text>
        <Text style={[typography.caption, { color: colors.textSecondary }]}>Changing a tier affects new eligible gift earnings only. Each earning keeps its recorded rate. Activation does not verify identity, reconcile Apple proceeds, enable Paystack transfers, or bypass payout holds. Withdrawals remain separately gated.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}
