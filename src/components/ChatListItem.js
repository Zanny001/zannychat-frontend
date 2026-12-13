import React from 'react';
import { Pressable, TouchableOpacity, View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Avatar from './Avatar';
import { useTheme } from '../theme/ThemeContext';
import { hexToRgba } from '../utils/color';

// Conversation rows prioritize fast scanning over decorative containers.
// The adjacent overflow action makes management discoverable; long-press is
// retained as a convenient shortcut for existing users.
export default function ChatListItem({ conversation, onPress, onLongPressActions, onOpenActions }) {
  const { colors, spacing, typography, radii } = useTheme();
  const item = conversation || {};
  const participant = item.participant || {};
  const {
    lastMessage = '',
    lastMessageAt = '',
    unreadCount = 0,
    isGroup,
    isFavorite,
    isMuted,
  } = item;

  const displayName = participant.name || (isGroup ? 'Group conversation' : 'Unknown chat');
  const preview = lastMessage || 'Start a conversation';
  const unreadLabel = unreadCount > 99 ? '99+' : String(unreadCount);

  return (
    <View
      style={[
        styles.row,
        {
          borderBottomColor: hexToRgba(colors.textPrimary, 0.05),
          borderColor: unreadCount > 0 ? hexToRgba(colors.primary, 0.2) : hexToRgba(colors.textPrimary, 0.055),
          backgroundColor: unreadCount > 0 ? hexToRgba(colors.primary, 0.055) : hexToRgba(colors.surface, 0.16),
        },
      ]}
    >
      <Pressable
        disabled={!onPress}
        onPress={onPress}
        onLongPress={onLongPressActions}
        delayLongPress={450}
        accessibilityRole="button"
        accessibilityLabel={`${displayName}, ${preview}${unreadCount > 0 ? `, ${unreadCount} unread` : ''}`}
        accessibilityHint="Open conversation. Long-press or use the adjacent more actions button for chat options."
        style={({ pressed }) => [
          styles.mainPressable,
          pressed && { backgroundColor: hexToRgba(colors.primary, 0.12) },
        ]}
      >
        <Avatar
          size={54}
          name={displayName}
          color={participant.avatarColor}
          imageUrl={participant.avatarUrl}
          online={isGroup ? undefined : participant.online}
          isGroup={isGroup}
        />

        <View style={[styles.details, { marginLeft: spacing.sm }]}>
          <View style={styles.topLine}>
            <View style={styles.nameRow}>
              {isFavorite ? (
                <Ionicons name="star" size={13} color={colors.gold} style={{ marginRight: spacing.xxs }} />
              ) : null}
              {isMuted ? (
                <Ionicons name="volume-mute-outline" size={14} color={colors.textSecondary} style={{ marginRight: spacing.xxs }} />
              ) : null}
              <Text
                style={[typography.bodyStrong, { color: colors.textPrimary, flexShrink: 1, minWidth: 0 }]}
                numberOfLines={1}
              >
                {displayName}
              </Text>
            </View>
            {!!lastMessageAt && (
              <Text
                style={[typography.small, styles.timestamp, { color: colors.textSecondary }]}
                numberOfLines={1}
              >
                {lastMessageAt}
              </Text>
            )}
          </View>

          <View style={styles.bottomLine}>
            <Text
              style={[
                unreadCount > 0 ? typography.bodyStrong : typography.caption,
                { color: unreadCount > 0 ? colors.textPrimary : colors.textSecondary, flex: 1, minWidth: 0 },
              ]}
              numberOfLines={1}
            >
              {preview}
            </Text>
            {unreadCount > 0 ? (
              <View
                style={[
                  styles.badge,
                  { backgroundColor: colors.primary, borderRadius: radii.pill, marginLeft: spacing.sm },
                ]}
                accessible={false}
              >
                <Text style={[styles.badgeText, { color: colors.onPrimary }]}>{unreadLabel}</Text>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>

      {onOpenActions ? (
        <TouchableOpacity
          onPress={onOpenActions}
          accessibilityRole="button"
          accessibilityLabel={`More actions for ${displayName}`}
          accessibilityHint="Favorite, mute, archive or delete this chat"
          hitSlop={4}
          style={styles.moreActionsButton}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 82,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 5,
    borderRadius: 17,
    borderWidth: 1,
    borderBottomWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  mainPressable: {
    flex: 1,
    minWidth: 0,
    minHeight: 80,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 11,
  },
  moreActionsButton: {
    width: 44,
    minWidth: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
    borderRadius: 14,
  },
  details: { flex: 1, minWidth: 0 },
  topLine: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0, overflow: 'hidden' },
  timestamp: { marginLeft: 8, maxWidth: '38%', flexShrink: 0, fontVariant: ['tabular-nums'] },
  bottomLine: { flexDirection: 'row', alignItems: 'center', marginTop: 4, minWidth: 0 },
  badge: {
    minWidth: 22,
    minHeight: 22,
    paddingHorizontal: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 11, fontFamily: 'Manrope_700Bold', fontVariant: ['tabular-nums'] },
});
