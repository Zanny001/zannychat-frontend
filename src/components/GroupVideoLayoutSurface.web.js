import React, { useEffect, useRef } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Avatar from './Avatar';

const CORNERS = [
  { top: 12, right: 12 },
  { top: 12, left: 12 },
  { bottom: 12, left: 12 },
  { bottom: 12, right: 12 },
];

function getName(entry) {
  return entry?.name || entry?.participant?.name || (entry?.isLocal ? 'You' : 'Participant');
}

function WebTile({ entry, colors, typography, style, label, onPress, compact = false }) {
  const elementRef = useRef(null);
  useEffect(() => {
    if (!entry?.track || !elementRef.current) return undefined;
    const element = entry.track.attach();
    element.autoplay = true;
    element.playsInline = true;
    element.muted = Boolean(entry.isLocal);
    element.style.width = '100%';
    element.style.height = '100%';
    element.style.objectFit = 'cover';
    elementRef.current.replaceChildren(element);
    return () => {
      entry.track.detach(element);
      elementRef.current?.replaceChildren();
    };
  }, [entry?.track, entry?.isLocal]);

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${getName(entry)} video${entry.isLocal ? ', you' : ''}${entry.cameraOff ? ', camera off' : ''}${entry.isSpeaking ? ', speaking' : ''}`}
      style={[{ minWidth: 0, minHeight: 100, borderRadius: 18, borderWidth: 1, borderColor: entry?.isSpeaking ? colors.accent || colors.primary : colors.border, backgroundColor: colors.surface, overflow: 'hidden' }, style]}
    >
      {entry?.track ? (
        <View ref={elementRef} style={{ flex: 1, width: '100%', minHeight: 100 }} />
      ) : (
        <View style={{ flex: 1, minHeight: 100, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 10 }}>
          <Avatar name={getName(entry)} color={colors.primary} size={compact ? 34 : 56} />
          <Text style={[typography?.small, { color: colors.textSecondary }]}>{entry?.cameraOff ? 'Camera off' : 'Video unavailable'}</Text>
        </View>
      )}
      <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: 9, paddingVertical: 7, backgroundColor: 'rgba(5,8,20,0.64)' }}>
        <Text numberOfLines={1} style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '800' }}>{getName(entry)}{entry?.isLocal ? ' · You' : ''}</Text>
        {label ? <Text style={{ color: '#D8D8E7', fontSize: 9, fontWeight: '800', letterSpacing: 0.6 }}>{label}</Text> : null}
      </View>
    </Pressable>
  );
}

export default function GroupVideoLayoutSurface({
  mode = 'auto',
  entries = [],
  activeSpeakerIdentity = null,
  pinnedParticipantId = null,
  floatingSelfView = true,
  splitSwapped = false,
  selfViewCorner = 0,
  onPin,
  onMovePip,
  colors,
  typography,
  width = 390,
  compact = false,
}) {
  const local = entries.find((entry) => entry.isLocal) || null;
  const remoteEntries = entries.filter((entry) => !entry.isLocal);
  const active = entries.find((entry) => entry.identity === activeSpeakerIdentity) || null;
  const fallback = remoteEntries[0] || entries[0] || null;
  const featured = entries.find((entry) => entry.identity === pinnedParticipantId) || active || fallback;
  const splitRemote = active && !active.isLocal ? active : remoteEntries[0] || null;
  const splitEntries = splitSwapped ? [splitRemote, local] : [local, splitRemote];
  const corner = CORNERS[((selfViewCorner % CORNERS.length) + CORNERS.length) % CORNERS.length];

  if (mode === 'gallery') {
    return floatingSelfView && local ? (
      <View pointerEvents="box-none" style={{ position: 'absolute', inset: 0, zIndex: 8 }}>
        <WebTile entry={local} colors={colors} typography={typography} compact style={[{ position: 'absolute', width: Math.min(132, Math.max(100, width * 0.29)), height: Math.min(176, Math.max(132, width * 0.38)), borderWidth: 2, borderColor: colors.accent || colors.primary }, corner]} onPress={() => onPin?.(local.identity)} />
        <Pressable onPress={onMovePip} accessibilityRole="button" accessibilityLabel="Move floating self view to another corner" style={[{ position: 'absolute', width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceElevated || colors.surface, borderWidth: 1, borderColor: colors.border }, corner.top !== undefined ? { top: corner.top + 6 } : { bottom: corner.bottom + 6 }, corner.left !== undefined ? { left: corner.left + 6 } : { right: corner.right + 6 }]}>
          <Ionicons name="move-outline" size={15} color={colors.textPrimary} />
        </Pressable>
      </View>
    ) : null;
  }

  if (mode === 'self-focus') {
    const pip = splitRemote;
    return (
      <View style={{ flex: 1, minHeight: compact ? 180 : 260, padding: 8 }}>
        <WebTile entry={local} colors={colors} typography={typography} style={{ flex: 1, minHeight: 220, borderRadius: 22 }} label="SELF VIEW · YOU" onPress={() => local && onPin?.(local.identity)} />
        {pip ? (
          <>
            <WebTile entry={pip} colors={colors} typography={typography} compact style={[{ position: 'absolute', width: Math.min(148, Math.max(112, width * 0.34)), height: Math.min(190, Math.max(144, width * 0.44)), borderWidth: 2, borderColor: colors.accent || colors.primary }, corner]} label={pip.isSpeaking ? 'SPEAKING NOW' : 'IN THE ROOM'} onPress={() => onPin?.(pip.identity)} />
            <Pressable onPress={onMovePip} accessibilityRole="button" accessibilityLabel="Move remote video window to another corner" style={[{ position: 'absolute', width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceElevated || colors.surface, borderWidth: 1, borderColor: colors.border }, corner.top !== undefined ? { top: corner.top + 6 } : { bottom: corner.bottom + 6 }, corner.left !== undefined ? { left: corner.left + 6 } : { right: corner.right + 6 }]}>
              <Ionicons name="move-outline" size={15} color={colors.textPrimary} />
            </Pressable>
          </>
        ) : null}
      </View>
    );
  }

  if (mode === 'split-horizontal' || mode === 'split-vertical') {
    const vertical = mode === 'split-vertical';
    return (
      <View style={{ flex: 1, minHeight: compact ? 220 : 300, flexDirection: vertical ? 'column' : 'row', gap: 8, padding: 8 }}>
        {splitEntries.map((entry, index) => entry ? (
          <WebTile key={entry.identity} entry={entry} colors={colors} typography={typography} style={{ flex: 1, minHeight: 110 }} label={entry.isLocal ? 'YOU' : entry.isSpeaking ? 'SPEAKING NOW' : 'PARTICIPANT'} onPress={() => onPin?.(entry.identity)} />
        ) : (
          <View key={`split-empty-${index}`} style={{ flex: 1, minHeight: 110, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center', gap: 8 }}>
            <Ionicons name="people-outline" size={28} color={colors.textSecondary} />
            <Text style={[typography?.small, { color: colors.textSecondary }]}>Waiting for another participant</Text>
          </View>
        ))}
      </View>
    );
  }

  if (mode === 'sidebar' && width >= 760) {
    return (
      <View style={{ flex: 1, minHeight: 280, flexDirection: 'row', gap: 10, padding: 8 }}>
        <View style={{ flex: 1, minWidth: 0, position: 'relative' }}>
          <WebTile entry={featured} colors={colors} typography={typography} style={{ flex: 1, minHeight: 260 }} label={active?.identity === featured?.identity ? 'SPEAKING NOW' : pinnedParticipantId ? 'PINNED FOR YOU' : 'AUTO STAGE'} onPress={() => featured && onPin?.(featured.identity)} />
          {floatingSelfView && local && featured?.identity !== local.identity ? (
            <>
              <WebTile entry={local} colors={colors} typography={typography} compact style={[{ position: 'absolute', width: Math.min(126, Math.max(96, width * 0.17)), height: 154, borderWidth: 2, borderColor: colors.accent || colors.primary }, corner]} onPress={() => onPin?.(local.identity)} />
              <Pressable onPress={onMovePip} accessibilityRole="button" accessibilityLabel="Move floating self view to another corner" style={[{ position: 'absolute', width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceElevated || colors.surface, borderWidth: 1, borderColor: colors.border }, corner.top !== undefined ? { top: corner.top + 6 } : { bottom: corner.bottom + 6 }, corner.left !== undefined ? { left: corner.left + 6 } : { right: corner.right + 6 }]}>
                <Ionicons name="move-outline" size={14} color={colors.textPrimary} />
              </Pressable>
            </>
          ) : null}
        </View>
        <ScrollView style={{ width: Math.min(190, Math.max(140, width * 0.2)), flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
          {entries.filter((entry) => entry.identity !== featured?.identity && !(floatingSelfView && entry.isLocal)).map((entry) => (
            <WebTile key={entry.identity} entry={entry} colors={colors} typography={typography} compact style={{ width: '100%', height: 150 }} onPress={() => onPin?.(entry.identity)} />
          ))}
        </ScrollView>
      </View>
    );
  }

  if (mode === 'auto' || mode === 'sidebar') {
    return (
      <View style={{ flex: 1, minHeight: 240, padding: 8, gap: 8 }}>
        <View style={{ flex: 1, minHeight: compact ? 170 : 230 }}>
          <WebTile entry={featured} colors={colors} typography={typography} style={{ flex: 1, minHeight: 170 }} label={active?.identity === featured?.identity ? 'SPEAKING NOW' : pinnedParticipantId ? 'PINNED FOR YOU' : 'AUTO STAGE'} onPress={() => featured && onPin?.(featured.identity)} />
          {!active && !pinnedParticipantId ? (
            <View pointerEvents="none" style={{ position: 'absolute', top: 10, right: 10, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(7,10,24,0.78)' }}>
              <Text style={{ color: '#FFFFFF', fontSize: 9, fontWeight: '800' }}>WAITING FOR A SPEAKER</Text>
            </View>
          ) : null}
          {floatingSelfView && local && featured?.identity !== local.identity ? (
            <>
              <WebTile entry={local} colors={colors} typography={typography} compact style={[{ position: 'absolute', width: Math.min(126, Math.max(96, width * 0.28)), height: Math.min(168, Math.max(126, width * 0.37)), borderWidth: 2, borderColor: colors.accent || colors.primary }, corner]} onPress={() => onPin?.(local.identity)} />
              <Pressable onPress={onMovePip} accessibilityRole="button" accessibilityLabel="Move floating self view to another corner" style={[{ position: 'absolute', width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceElevated || colors.surface, borderWidth: 1, borderColor: colors.border }, corner.top !== undefined ? { top: corner.top + 6 } : { bottom: corner.bottom + 6 }, corner.left !== undefined ? { left: corner.left + 6 } : { right: corner.right + 6 }]}>
                <Ionicons name="move-outline" size={14} color={colors.textPrimary} />
              </Pressable>
            </>
          ) : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          {entries.filter((entry) => entry.identity !== featured?.identity && !(floatingSelfView && entry.isLocal)).map((entry) => (
            <WebTile key={entry.identity} entry={entry} colors={colors} typography={typography} compact style={{ width: 116, height: 146 }} onPress={() => onPin?.(entry.identity)} />
          ))}
        </ScrollView>
      </View>
    );
  }
  return null;
}
