import React from 'react';
import { View, Text, Pressable, Modal, ScrollView, StyleSheet, Platform, useWindowDimensions } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../theme/ThemeContext';
import { hexToRgba } from '../utils/color';

// A compact floating action panel for attachment, reaction and conversation actions.
// All actions use Pressable so keyboard, screen-reader and pressed states
// behave consistently with the rest of the shared interaction system.
//
// options: [{ key, label, icon?, destructive?, disabled?, onPress }]
// reactions (optional): [ { emoji, active?, onPress } ]
export default function ActionSheet({ visible, title, options = [], reactions, onClose, variant = 'list' }) {
  const { colors, spacing, radii, typography, resolvedMode } = useTheme();
  const insets = useSafeAreaInsets();
  const { width: viewportWidth } = useWindowDimensions();
  const gridColumns = viewportWidth >= 760 ? 4 : viewportWidth >= 420 ? 3 : 2;
  const supportsBackdropBlur = Platform.OS !== 'android' || Number(Platform.Version) >= 31;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, Platform.OS === 'web' && styles.webBackdrop]}
        onPress={onClose}
        accessible={false}
      >
        <Pressable
          style={[
            styles.sheet,
            {
              paddingBottom: 12,
              marginBottom: Platform.OS === 'web' ? 0 : Math.max(12, insets.bottom + 8),
              backgroundColor: hexToRgba(colors.surface, 0.82),
              borderColor: hexToRgba(colors.textPrimary, 0.12),
              borderTopLeftRadius: radii.lg,
              borderTopRightRadius: radii.lg,
              borderBottomLeftRadius: radii.lg,
              borderBottomRightRadius: radii.lg,
              maxHeight: '68%',
              width: Platform.OS === 'web' ? '92%' : '94%',
              maxWidth: Platform.OS === 'web' ? 420 : 520,
              alignSelf: 'center',
            },
          ]}
          onPress={(event) => event.stopPropagation()}
          accessible={false}
          accessibilityViewIsModal
        >
          {supportsBackdropBlur ? (
            <BlurView
              intensity={40}
              tint={resolvedMode}
              style={StyleSheet.absoluteFill}
              experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
            />
          ) : null}
          <ScrollView style={styles.content} contentContainerStyle={styles.contentContainer} showsVerticalScrollIndicator={false}>
          <View style={[styles.grabber, { backgroundColor: hexToRgba(colors.textPrimary, 0.25) }]} />

          {title ? (
            <View style={{ paddingHorizontal: spacing.md, marginBottom: spacing.md, gap: 4 }}>
              <Text style={[typography.small, { color: colors.primary, fontWeight: '800', letterSpacing: 1.15 }]}>
                ZANNYCHAT · QUICK ACTIONS
              </Text>
              <Text numberOfLines={1} style={[typography.title, { color: colors.textPrimary }]}>
                {title}
              </Text>
            </View>
          ) : null}

          {reactions ? (
            <View style={[styles.reactionRow, { marginBottom: spacing.sm, paddingHorizontal: spacing.md }]}>
              {reactions.map((reaction) => (
                <Pressable
                  key={reaction.emoji}
                  onPress={reaction.onPress}
                  accessibilityLabel={`React with ${reaction.emoji}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: Boolean(reaction.active) }}
                  style={({ pressed }) => [
                    styles.reactionChip,
                    {
                      backgroundColor: reaction.active ? hexToRgba(colors.primary, 0.22) : hexToRgba(colors.surfaceAlt, 0.6),
                      borderColor: reaction.active ? colors.primary : 'transparent',
                    },
                    pressed && { backgroundColor: hexToRgba(colors.primary, 0.28) },
                  ]}
                >
                  <Text style={{ fontSize: 22 }}>{reaction.emoji}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          {variant === 'grid' ? (
            <View style={[styles.gridOptions, { paddingHorizontal: spacing.md }]}>
              {options.map((option, index) => (
                <Pressable
                  key={option.key || index}
                  disabled={Boolean(option.disabled)}
                  onPress={option.onPress}
                  accessibilityLabel={option.label}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: Boolean(option.disabled) }}
                  style={({ pressed }) => [
                    styles.gridOption,
                    {
                      width: `${100 / gridColumns - 2}%`,
                      backgroundColor: hexToRgba(colors.surfaceAlt, 0.56),
                      borderColor: hexToRgba(option.destructive ? colors.danger : colors.primary, 0.2),
                    },
                    pressed && { backgroundColor: hexToRgba(colors.primary, 0.14), borderColor: colors.primary },
                    option.disabled && { opacity: 0.45 },
                  ]}
                >
                  {option.icon ? (
                    <View style={{
                      width: 46,
                      height: 46,
                      borderRadius: 16,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: option.destructive ? hexToRgba(colors.danger, 0.12) : hexToRgba(colors.primary, 0.12),
                      borderWidth: 1,
                      borderColor: option.destructive ? hexToRgba(colors.danger, 0.22) : hexToRgba(colors.primary, 0.2),
                    }}>
                      <Ionicons name={option.icon} size={22} color={option.destructive ? colors.danger : colors.primary} />
                    </View>
                  ) : null}
                  <Text numberOfLines={2} style={[typography.small, styles.gridOptionLabel, { color: option.destructive ? colors.danger : colors.textPrimary }]}>
                    {option.label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : options.map((option, index) => (
            <Pressable
              key={option.key || index}
              disabled={Boolean(option.disabled)}
              onPress={option.onPress}
              accessibilityLabel={option.label}
              accessibilityRole="button"
              accessibilityState={{ disabled: Boolean(option.disabled) }}
              style={({ pressed }) => [
                styles.optionRow,
                {
                  paddingHorizontal: spacing.md,
                  borderTopWidth: index === 0 ? 0 : StyleSheet.hairlineWidth,
                  borderTopColor: hexToRgba(colors.textPrimary, 0.08),
                },
                pressed && { backgroundColor: hexToRgba(colors.primary, 0.08) },
                option.disabled && { opacity: 0.45 },
              ]}
            >
              {option.icon ? (
                <View style={{
                  width: 36,
                  height: 36,
                  borderRadius: 12,
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginRight: spacing.sm,
                  backgroundColor: option.destructive ? hexToRgba(colors.danger, 0.1) : hexToRgba(colors.primary, 0.1),
                  borderWidth: 1,
                  borderColor: option.destructive ? hexToRgba(colors.danger, 0.2) : hexToRgba(colors.primary, 0.16),
                }}>
                  <Ionicons name={option.icon} size={19} color={option.destructive ? colors.danger : colors.primary} />
                </View>
              ) : null}
              <Text style={[typography.body, { color: option.destructive ? colors.danger : colors.textPrimary, flex: 1 }]}>
                {option.label}
              </Text>
            </Pressable>
          ))}

          <Pressable
            onPress={onClose}
            accessibilityLabel="Cancel"
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.optionRow,
              styles.cancelRow,
              { paddingHorizontal: spacing.md },
              pressed && { backgroundColor: hexToRgba(colors.primary, 0.08) },
            ]}
          >
            <Text style={[typography.bodyStrong, { color: colors.textSecondary, flex: 1, textAlign: 'center' }]}>
              Cancel
            </Text>
          </Pressable>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.24)',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  webBackdrop: { justifyContent: 'center' },
  sheet: {
    overflow: 'hidden',
    borderWidth: 1,
    borderBottomWidth: 1,
    paddingTop: 10,
    paddingBottom: 12,
    marginHorizontal: 12,
  },
  content: { flexShrink: 1 },
  contentContainer: { paddingBottom: 4 },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    marginBottom: 10,
  },
  reactionRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 10 },
  reactionChip: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionRow: { minHeight: 52, flexDirection: 'row', alignItems: 'center', paddingVertical: 8 },
  gridOptions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  gridOption: { minHeight: 96, borderWidth: 1, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 12, gap: 9 },
  gridOptionLabel: { textAlign: 'center', fontWeight: '700', lineHeight: 17 },
  cancelRow: { marginTop: 6 },
});
