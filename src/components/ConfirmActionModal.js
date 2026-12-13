import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../theme/ThemeContext';

export default function ConfirmActionModal({
  visible,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}) {
  const { colors, typography } = useTheme();

  return (
    <Modal transparent visible={Boolean(visible)} animationType="fade" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
          accessibilityViewIsModal
        >
          <Text style={[typography.title, { color: colors.textPrimary }]}>{title}</Text>
          <Text style={[typography.body, { color: colors.textSecondary, marginTop: 8 }]}>{message}</Text>
          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              accessibilityRole="button"
              accessibilityLabel={cancelLabel}
              style={[styles.button, { backgroundColor: colors.surfaceAlt || colors.surface, borderColor: colors.border }]}
            >
              <Text style={[typography.body, { color: colors.textPrimary }]}>{cancelLabel}</Text>
            </Pressable>
            <Pressable
              onPress={onConfirm}
              accessibilityRole="button"
              accessibilityLabel={confirmLabel}
              style={[styles.button, styles.dangerButton, { backgroundColor: colors.danger, borderColor: colors.danger }]}
            >
              <Text style={[typography.body, { color: '#FFFFFF', fontWeight: '700' }]}>{confirmLabel}</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, backgroundColor: 'rgba(3, 5, 14, 0.72)' },
  card: { width: '100%', maxWidth: 420, borderRadius: 24, borderWidth: 1, padding: 22 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 22 },
  button: { minHeight: 46, minWidth: 112, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  dangerButton: { borderWidth: 1 },
});
