import React from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

function formatNaira(amountMinor) {
  const amount = Number(amountMinor || 0);
  if (!Number.isSafeInteger(amount) || amount < 0) return '—';
  return new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(amount / 100);
}

export default function PayoutRequestReviewCard({ item, colors, typography, reason, onReason, onDecision, busy }) {
  const fieldStyle = {
    minHeight: 78,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: colors.textPrimary,
    backgroundColor: colors.background,
    textAlignVertical: 'top',
  };
  const beneficiary = item.beneficiary || {};
  return (
    <View style={{ borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 18, padding: 15, gap: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Text style={{ color: colors.textPrimary, fontWeight: '900', flex: 1 }}>Creator withdrawal</Text>
        <Text style={{ color: colors.warning || '#B98227', fontSize: 11, fontWeight: '900' }}>AWAITING REVIEW</Text>
      </View>
      <Text style={{ color: colors.primary, fontSize: 22, fontWeight: '900' }}>{formatNaira(item.amount_minor)}</Text>
      <Text selectable style={{ color: colors.textSecondary, fontSize: 12 }}>Creator ID: {item.creator_id}</Text>
      <View style={{ padding: 12, borderRadius: 12, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, gap: 4 }}>
        <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>{beneficiary.bank_name || 'Verified bank account'}</Text>
        <Text style={{ color: colors.textSecondary, fontSize: 13 }}>{beneficiary.account_name || 'Account name unavailable'} · ending {beneficiary.account_last4 || '----'}</Text>
        <Text style={[typography.caption, { color: colors.textSecondary }]}>Requested: {item.requested_at ? new Date(item.requested_at).toLocaleString() : '—'}</Text>
      </View>
      <Text style={{ color: colors.textPrimary, fontWeight: '800' }}>Decision reason (required)</Text>
      <TextInput
        value={reason}
        onChangeText={onReason}
        multiline
        maxLength={500}
        accessibilityRole="text"
        accessibilityLabel="Payout approval or rejection reason"
        placeholder="Record the evidence or control that supports this decision (10–500 characters)."
        placeholderTextColor={colors.textSecondary}
        style={fieldStyle}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TouchableOpacity disabled={busy || reason.trim().length < 10} onPress={() => onDecision('reject')} accessibilityRole="button" accessibilityLabel="Reject creator withdrawal"
          style={{ flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.danger || '#D65A72', alignItems: 'center', justifyContent: 'center', opacity: busy || reason.trim().length < 10 ? 0.45 : 1 }}>
          <Text style={{ color: colors.danger || '#D65A72', fontWeight: '900' }}>Reject</Text>
        </TouchableOpacity>
        <TouchableOpacity disabled={busy || reason.trim().length < 10} onPress={() => onDecision('approve')} accessibilityRole="button" accessibilityLabel="Approve creator withdrawal"
          style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: busy || reason.trim().length < 10 ? 0.45 : 1 }}>
          <Text style={{ color: '#FFFFFF', fontWeight: '900' }}>Approve & submit</Text>
        </TouchableOpacity>
      </View>
      <Text style={[typography.caption, { color: colors.textSecondary }]}>Approval submits this exact reserved payout to ZannyPay. Rejection cancels it and releases the creator's reserved earnings.</Text>
    </View>
  );
}
