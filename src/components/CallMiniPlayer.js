import React, { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { hexToRgba } from '../utils/color';
import Avatar from './Avatar';

export default function CallMiniPlayer({ call, onRestore, onEnd }) {
  const { colors, typography, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const [confirmingEnd, setConfirmingEnd] = useState(false);
  if (!call) return null;

  const isVideo = call.callType === 'video';
  const isGroup = Boolean(call.isGroup);
  const title = call.title || (isGroup ? 'Group call' : 'ZannyChat contact');
  const kind = isGroup
    ? (isVideo ? 'Group video call' : 'Group audio call')
    : (isVideo ? 'Private video call' : 'Private audio call');
  const status = call.status || 'Call in progress';
  const isInterrupted = /reconnect|disconnect|unavailable|ended|failed/i.test(status);

  return (
    <View pointerEvents="box-none" style={StyleSheet.absoluteFill}>
      <View
        style={[
          styles.positioner,
          {
            bottom: Math.max(insets.bottom + 78, 88),
            paddingHorizontal: spacing.md,
          },
        ]}
      >
        <View
          style={[
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              shadowColor: colors.primary,
            },
          ]}
        >
          <Pressable
            onPress={onRestore}
            accessibilityRole="button"
            accessibilityLabel={`Return to ${kind} with ${title}`}
            style={({ pressed }) => [styles.restore, pressed && { opacity: 0.78 }]}
          >
            <Avatar
              name={title}
              color={call.avatarColor || colors.primary}
              imageUrl={call.avatarUrl}
              size={44}
              isGroup={isGroup}
            />
            <View style={styles.copy}>
              <Text numberOfLines={1} style={[typography.body, { color: colors.textPrimary }]}>{title}</Text>
              <View style={styles.statusRow}>
                <Ionicons
                  name={isInterrupted ? 'alert-circle-outline' : isVideo ? 'videocam' : 'call'}
                  size={13}
                  color={isInterrupted ? colors.warning || colors.danger : colors.success || colors.primary}
                />
                <Text numberOfLines={1} style={[typography.caption, { color: isInterrupted ? colors.warning || colors.danger : colors.textSecondary }]}>
                  {kind} · {status}
                </Text>
              </View>
            </View>
            <Ionicons name="chevron-up" size={20} color={colors.textSecondary} />
          </Pressable>
          <Pressable
            onPress={() => (call.endLabel === 'End room' ? setConfirmingEnd(true) : onEnd?.())}
            accessibilityRole="button"
            accessibilityLabel={call.endLabel || 'End call'}
            hitSlop={8}
            style={({ pressed }) => [
              styles.end,
              { backgroundColor: colors.danger, borderColor: hexToRgba(colors.danger, 0.42) },
              pressed && { opacity: 0.8, transform: [{ scale: 0.96 }] },
            ]}
          >
            <Ionicons name="call" size={18} color="#FFFFFF" style={{ transform: [{ rotate: '135deg' }] }} />
          </Pressable>
        </View>
      </View>
      <Modal transparent visible={confirmingEnd} animationType="fade" onRequestClose={() => setConfirmingEnd(false)}>
        <View style={styles.confirmBackdrop}>
          <View style={[styles.confirmCard, { backgroundColor: colors.surface, borderColor: colors.border }]} accessibilityViewIsModal>
            <Text style={[typography.title, { color: colors.textPrimary }]}>End room for everyone?</Text>
            <Text style={[typography.body, { color: colors.textSecondary, marginTop: 8 }]}>All participants will be disconnected from this room.</Text>
            <View style={styles.confirmActions}>
              <Pressable onPress={() => setConfirmingEnd(false)} accessibilityRole="button" style={[styles.confirmButton, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                <Text style={[typography.body, { color: colors.textPrimary }]}>Keep room</Text>
              </Pressable>
              <Pressable onPress={() => { setConfirmingEnd(false); onEnd?.(); }} accessibilityRole="button" accessibilityLabel="Confirm end room for everyone" style={[styles.confirmButton, styles.confirmDanger, { backgroundColor: colors.danger, borderColor: colors.danger }]}>
                <Text style={[typography.body, { color: '#FFFFFF', fontWeight: '700' }]}>End room</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  positioner: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1000, elevation: 20 },
  card: { width: '100%', maxWidth: 760, minHeight: 76, flexDirection: 'row', alignItems: 'center', borderRadius: 22, borderWidth: 1, padding: 10, shadowOpacity: 0.2, shadowRadius: 18, shadowOffset: { width: 0, height: 7 } },
  restore: { flex: 1, minWidth: 0, minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 3 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  statusRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  end: { width: 46, height: 46, borderRadius: 23, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginLeft: 10 },
  confirmBackdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(3, 5, 14, 0.72)' },
  confirmCard: { width: '100%', maxWidth: 420, borderRadius: 24, borderWidth: 1, padding: 22 },
  confirmActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 22 },
  confirmButton: { minHeight: 46, minWidth: 112, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  confirmDanger: { borderWidth: 1 },
});
