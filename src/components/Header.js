import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { hexToRgba } from '../utils/color';
import Knot from './Knot';
import Avatar from './Avatar';

// brand=true renders the ZannyChat mark + wordmark instead of a plain
// title — used on tab-root screens (Profile) where there's no
// "back" context and the header's job is identity, not navigation.
// Screens reached with a back button (Chat, New chat, Settings) pass
// their own title instead — repeating the app logo next to a
// contact's name would just be noise.
export default function Header({ title, onBack, right, subtitle, eyebrow, brand = false, onTitlePress, avatar }) {
  const { colors, mood, spacing, typography, layout, resolvedMode } = useTheme();
  // Blur is decorative; keep a crisp tinted fallback on Android 10/11.
  const supportsBackdropBlur = Platform.OS !== 'android' || Number(Platform.Version) >= 31;

  return (
    <View style={[styles.wrap, { borderBottomColor: hexToRgba(colors.textPrimary, 0.08) }]}>
      {supportsBackdropBlur ? (
        <BlurView
          intensity={28}
          tint={resolvedMode}
          style={StyleSheet.absoluteFill}
          experimentalBlurMethod={Platform.OS === 'android' ? 'dimezisBlurView' : undefined}
        />
      ) : null}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: hexToRgba(colors.background, 0.62) }]} />
      <View pointerEvents="none" style={[styles.specular, { backgroundColor: hexToRgba('#FFFFFF', 0.12) }]} />

      <View style={[styles.container, { minHeight: layout.headerHeight, paddingHorizontal: spacing.md, paddingVertical: spacing.xs }]}>
        <View style={styles.left}>
          {onBack && (
            <Pressable
              onPress={onBack}
              hitSlop={10}
              style={({ pressed }) => [
                styles.backButton,
                { marginRight: spacing.sm, backgroundColor: colors.surface, borderColor: colors.border },
                pressed && { backgroundColor: hexToRgba(colors.primary, 0.12) },
              ]}
              accessibilityLabel="Go back"
              accessibilityRole="button"
            >
              <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
            </Pressable>
          )}
          {brand ? (
            <View style={styles.brandRow}>
              <Knot size={24} signalColor={mood.signal} threadColor={mood.thread} strokeWidth={5} />
              <Text style={[typography.title, { color: colors.textPrimary, marginLeft: 8 }]}>{title}</Text>
            </View>
          ) : (
            <Pressable
              disabled={!onTitlePress}
              onPress={onTitlePress}
              style={({ pressed }) => [styles.titleContent, pressed && onTitlePress ? styles.titlePressed : undefined]}
              accessibilityRole={onTitlePress ? 'button' : undefined}
              accessibilityLabel={onTitlePress ? `View ${title} profile` : undefined}
            >
              <View style={styles.titleContentRow}>
                {avatar ? (
                  <Avatar
                    name={avatar.name || title}
                    color={avatar.color}
                    imageUrl={avatar.imageUrl}
                    size={avatar.size || 42}
                    online={avatar.isGroup ? undefined : avatar.online}
                    isGroup={Boolean(avatar.isGroup)}
                  />
                ) : null}
                <View style={[styles.titleTextBlock, avatar ? { marginLeft: spacing.sm } : null]}>
                  {eyebrow ? (
                    <Text style={[typography.small, styles.eyebrowText, { color: colors.warning || colors.primary }]} numberOfLines={1} ellipsizeMode="tail">
                      {eyebrow}
                    </Text>
                  ) : null}
                  <Text accessibilityRole="header" style={[typography.heading, styles.titleText, { color: colors.textPrimary }]} numberOfLines={1} ellipsizeMode="tail">
                    {title}
                  </Text>
                  {subtitle ? (
                    <Text style={[typography.caption, styles.subtitleText, { color: colors.textSecondary }]} numberOfLines={1} ellipsizeMode="tail">{subtitle}</Text>
                  ) : null}
                </View>
              </View>
            </Pressable>
          )}
        </View>
        <View style={[styles.right, { gap: spacing.xs }]}>{right}</View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderBottomWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  specular: { position: 'absolute', top: 0, left: 22, right: 22, height: 1 },
  container: {
    minHeight: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  left: { flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0, marginRight: 8 },
  backButton: { minWidth: 48, minHeight: 48, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  titlePressed: { opacity: 0.72 },
  eyebrowText: { fontSize: 9, lineHeight: 13, letterSpacing: 1.15, fontWeight: '800' },
  titleContent: { flex: 1, minWidth: 0 },
  titleContentRow: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' },
  titleTextBlock: { flex: 1, minWidth: 0 },
  titleText: { flexShrink: 1, minWidth: 0 },
  subtitleText: { flexShrink: 1, minWidth: 0 },
  brandRow: { flexDirection: 'row', alignItems: 'center' },
  right: { flexDirection: 'row', alignItems: 'center', flexShrink: 0 },
});
