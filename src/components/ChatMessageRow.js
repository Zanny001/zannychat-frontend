import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import ChatBubble from './ChatBubble';
import { useTheme } from '../theme/ThemeContext';

/**
 * Presentation-only row for the conversation timeline.
 * ChatScreen owns message state, permissions and callbacks; this component
 * owns only the day separator and message-bubble composition.
 */
export default function ChatMessageRow({
  item,
  mine = false,
  isGroup = false,
  status,
  seenByCount = 0,
  deliveredToCount = 0,
  reactions = [],
  reactionExtra = 0,
  searchHighlight = false,
  activeSearchHighlight = false,
  onSwipeReply,
  onShowActions,
  onViewImage,
  onSaveMedia,
  onOpenFile,
  onOpenContact,
}) {
  const { colors, spacing, typography } = useTheme();

  if (item?.type === 'day') {
    return (
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={item.label}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, marginVertical: spacing.md, paddingHorizontal: spacing.md }}
      >
        <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.borderSubtle || colors.border }} />
        <View style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface }}>
          <Text style={[typography.small, { color: colors.textSecondary }]}>{item.label}</Text>
        </View>
        <View style={{ flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.borderSubtle || colors.border }} />
      </View>
    );
  }

  return (
    <ChatBubble
      message={item}
      isMine={mine}
      senderName={isGroup && !mine ? item?.senderName : undefined}
      status={status}
      seenByCount={seenByCount}
      deliveredToCount={deliveredToCount}
      replyPreview={item?.replyPreview}
      reactions={reactions}
      reactionExtra={reactionExtra}
      searchHighlight={searchHighlight}
      activeSearchHighlight={activeSearchHighlight}
      onSwipeReply={onSwipeReply}
      onShowActions={onShowActions}
      onViewImage={onViewImage}
      onSaveMedia={onSaveMedia}
      onOpenFile={onOpenFile}
      onOpenContact={onOpenContact}
    />
  );
}
