import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Linking, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { File as ExpoFile, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { RoomEvent } from 'livekit-client';

const GROUP_CALL_FILE_TOPIC = 'zannychat.group-video.files.v1';
const GROUP_CALL_PRESENTATION_TOPIC = 'zannychat.group-video.presentation.v1';
const MAX_GROUP_CALL_FILE_BYTES = 25 * 1024 * 1024;

function safeFileName(value) {
  const normalized = String(value || 'shared-file').replace(/[\\/\\\\]/g, '_').replace(/[^a-zA-Z0-9._ -]/g, '_').trim();
  return (normalized || 'shared-file').slice(0, 120);
}

function formatBytes(value) {
  const bytes = Number(value) || 0;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isImage(mimeType) {
  return typeof mimeType === 'string' && mimeType.startsWith('image/');
}

export function useGroupCallFileSharing(room, onError) {
  const [sharedFiles, setSharedFiles] = useState([]);
  const [transfer, setTransfer] = useState(null);
  const [presentedFileId, setPresentedFileId] = useState(null);
  const activeRef = useRef(true);
  const objectUrlsRef = useRef(new Set());

  useEffect(() => () => {
    if (Platform.OS === 'web' && typeof URL !== 'undefined') {
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
      objectUrlsRef.current.clear();
    }
  }, []);

  useEffect(() => {
    activeRef.current = true;
    if (!room || typeof room.registerByteStreamHandler !== 'function') return undefined;

    const receiveFile = async (reader, participantInfo) => {
      try {
        const info = reader?.info || {};
        const reportedSize = Number(info.size) || 0;
        if (reportedSize > MAX_GROUP_CALL_FILE_BYTES) {
          for await (const _chunk of reader) { /* Drain rejected stream to release transport resources. */ }
          return;
        }
        reader.onProgress = (progress) => {
          if (activeRef.current) setTransfer({ direction: 'receive', name: safeFileName(info.name), progress: Math.max(0, Math.min(1, Number(progress) || 0)) });
        };
        const chunks = [];
        let totalBytes = 0;
        let overLimit = false;
        for await (const chunk of reader) {
          totalBytes += chunk.byteLength;
          if (totalBytes > MAX_GROUP_CALL_FILE_BYTES) {
            overLimit = true;
            chunks.length = 0;
            continue;
          }
          if (!overLimit) chunks.push(chunk);
        }
        if (overLimit || !totalBytes) return;
        const bytes = new Uint8Array(totalBytes);
        let offset = 0;
        for (const chunk of chunks) {
          bytes.set(chunk, offset);
          offset += chunk.byteLength;
        }
        if (!activeRef.current) return;
        const name = safeFileName(info.name);
        let fileUri;
        if (Platform.OS === 'web') {
          const objectUrl = URL.createObjectURL(new Blob([bytes], { type: info.mimeType || 'application/octet-stream' }));
          objectUrlsRef.current.add(objectUrl);
          fileUri = objectUrl;
        } else {
          const cacheFile = new ExpoFile(Paths.cache, `zannychat-${safeFileName(info.id)}-${name}`);
          cacheFile.create({ overwrite: true });
          cacheFile.write(bytes);
          fileUri = cacheFile.uri;
        }
        if (!activeRef.current) return;
        setSharedFiles((current) => {
          if (current.some((entry) => entry.id === info.id)) return current;
          return [{
            id: info.id || `received-${Date.now()}`,
            name,
            mimeType: info.mimeType || 'application/octet-stream',
            size: totalBytes,
            uri: fileUri,
            sharedBy: participantInfo?.name || 'Participant',
            isLocal: false,
          }, ...current];
        });
        setTransfer(null);
      } catch (error) {
        if (activeRef.current) {
          setTransfer(null);
          onError?.(error?.message || 'A shared file could not be received.');
        }
      }
    };

    const receivePresentationState = (payload, _participant, _kind, topic) => {
      if (topic !== GROUP_CALL_PRESENTATION_TOPIC) return;
      try {
        const message = JSON.parse(new TextDecoder().decode(payload));
        if (message.action === 'present' && typeof message.fileId === 'string') setPresentedFileId(message.fileId);
        if (message.action === 'close') setPresentedFileId(null);
      } catch (_) {}
    };
    room.registerByteStreamHandler(GROUP_CALL_FILE_TOPIC, receiveFile);
    room.on(RoomEvent.DataReceived, receivePresentationState);
    return () => {
      activeRef.current = false;
      room.unregisterByteStreamHandler?.(GROUP_CALL_FILE_TOPIC);
      room.off(RoomEvent.DataReceived, receivePresentationState);
    };
  }, [room, onError]);

  const shareFile = useCallback(async () => {
    if (!room?.localParticipant || room.state !== 'connected') {
      onError?.('Connect to the group call before sharing a file.');
      return;
    }
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        multiple: false,
        copyToCacheDirectory: true,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const file = Platform.OS === 'web' ? asset.file : new ExpoFile(asset.uri);
      const fileUri = asset.uri || file?.uri;
      const size = Number(asset.size) || Number(file?.size) || 0;
      if (!size) {
        onError?.('This file is empty or its size could not be read.');
        return;
      }
      if (size > MAX_GROUP_CALL_FILE_BYTES) {
        onError?.('Choose a file smaller than 25 MB for live in-call sharing.');
        return;
      }
      const name = safeFileName(asset.name || file.name);
      const mimeType = asset.mimeType || file?.type || 'application/octet-stream';
      setTransfer({ direction: 'send', name, progress: 0 });
      const bytes = Platform.OS === 'web'
        ? new Uint8Array(await (file?.arrayBuffer ? file.arrayBuffer() : (await fetch(asset.uri)).arrayBuffer()))
        : await file.bytes();
      const info = await room.localParticipant.sendBytes(bytes, {
        topic: GROUP_CALL_FILE_TOPIC,
        name,
        mimeType,
        onProgress: (progress) => {
          if (activeRef.current) setTransfer({ direction: 'send', name, progress: Math.max(0, Math.min(1, Number(progress) || 0)) });
        },
      });
      if (!activeRef.current) return;
      setSharedFiles((current) => [{
        id: info?.id || `local-${Date.now()}`,
        name,
        mimeType,
        size: bytes.byteLength,
        uri: fileUri,
        sharedBy: 'You',
        isLocal: true,
      }, ...current]);
      setTransfer(null);
    } catch (error) {
      setTransfer(null);
      onError?.(error?.message || 'The file could not be shared. Please try again.');
    }
  }, [onError, room]);

  const openSharedFile = useCallback(async (entry) => {
    const mimeType = String(entry?.mimeType || '').toLowerCase();
    const previewable = isImage(mimeType)
      || ['application/pdf', 'text/plain', 'text/csv', 'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.ms-powerpoint',
        'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'].includes(mimeType);
    if (!previewable) {
      onError?.('This file type is shared with everyone, but is not previewable inside ZannyChat. It has not been opened.');
      return;
    }
    try {
      if (Platform.OS === 'web') {
        await Linking.openURL(entry.uri);
        return;
      }
      await Sharing.shareAsync(entry.uri, { mimeType, dialogTitle: entry.name });
    } catch (_) {
      onError?.('This file cannot be opened from the system share sheet on this device. It is still available in the shared-files list.');
    }
  }, [onError]);

  const publishPresentationState = useCallback(async (message) => {
    if (!room?.localParticipant || room.state !== 'connected') return;
    const payload = new TextEncoder().encode(JSON.stringify(message));
    await room.localParticipant.publishData(payload, { reliable: true, topic: GROUP_CALL_PRESENTATION_TOPIC });
  }, [room]);

  const presentFile = useCallback(async (entry) => {
    setPresentedFileId(entry.id);
    try {
      await publishPresentationState({ action: 'present', fileId: entry.id });
    } catch (error) {
      onError?.(error?.message || 'The shared presentation could not be synchronized.');
    }
  }, [onError, publishPresentationState]);

  const closePresentation = useCallback(async () => {
    setPresentedFileId(null);
    try {
      await publishPresentationState({ action: 'close' });
    } catch (error) {
      onError?.(error?.message || 'The presentation could not be closed for everyone.');
    }
  }, [onError, publishPresentationState]);

  const presentedFile = sharedFiles.find((entry) => entry.id === presentedFileId) || null;
  return { sharedFiles, transfer, shareFile, openSharedFile, presentFile, closePresentation, presentedFile, presentedFileId };
}

export function GroupCallSharingPanel({
  colors,
  typography,
  sharedFiles = [],
  transfer = null,
  onShareFile,
  onOpenFile,
  onPresentFile,
  onClosePresentation,
  presentedFile = null,
  presentationPending = false,
  screenSharing = false,
  screenShareBusy = false,
  onToggleScreenShare,
  screenShareUnavailable = false,
  screenShareUnavailableReason = '',
}) {
  const [confirmScreenShare, setConfirmScreenShare] = useState(false);
  const requestScreenShare = () => {
    if (screenSharing) onToggleScreenShare?.();
    else setConfirmScreenShare(true);
  };
  return (
    <View style={{ width: '100%', gap: 10, paddingHorizontal: 12, paddingVertical: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text style={[typography?.bodyStrong, { color: colors.textPrimary }]}>Share with everyone</Text>
          <Text style={[typography?.caption, { color: colors.textSecondary }]}>Your shared screen and files are visible to you and the whole room.</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            onPress={onShareFile}
            disabled={Boolean(transfer)}
            accessibilityRole="button"
            accessibilityLabel="Choose a file to share with everyone"
            accessibilityState={{ disabled: Boolean(transfer) }}
            style={({ pressed }) => ({
              minHeight: 44, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1,
              borderColor: colors.border, backgroundColor: colors.surfaceAlt,
              flexDirection: 'row', alignItems: 'center', gap: 7, opacity: transfer ? 0.45 : pressed ? 0.76 : 1,
            })}
          >
            <Ionicons name="document-attach-outline" size={18} color={colors.textPrimary} />
            <Text style={[typography?.small, { color: colors.textPrimary, fontWeight: '700' }]}>File</Text>
          </Pressable>
          <Pressable
            onPress={requestScreenShare}
            disabled={screenShareBusy || screenShareUnavailable}
            accessibilityRole="button"
            accessibilityLabel={screenSharing ? 'Stop sharing your screen' : screenShareUnavailable ? (screenShareUnavailableReason || 'Screen sharing is unavailable') : 'Share your screen with everyone'}
            accessibilityState={{ selected: screenSharing, disabled: screenShareBusy || screenShareUnavailable }}
            style={({ pressed }) => ({
              minHeight: 44, paddingHorizontal: 12, borderRadius: 14, borderWidth: 1,
              borderColor: screenSharing ? colors.primary : colors.border,
              backgroundColor: screenSharing ? colors.primary : colors.surfaceAlt,
              flexDirection: 'row', alignItems: 'center', gap: 7,
              opacity: screenShareBusy || screenShareUnavailable ? 0.48 : pressed ? 0.76 : 1,
            })}
          >
            <Ionicons name={screenSharing ? 'stop-circle-outline' : 'desktop-outline'} size={18} color={screenSharing ? colors.onPrimary : colors.textPrimary} />
            <Text style={[typography?.small, { color: screenSharing ? colors.onPrimary : colors.textPrimary, fontWeight: '700' }]}>
              {screenShareBusy ? 'Starting…' : screenSharing ? 'Stop' : screenShareUnavailable ? 'Unavailable' : 'Screen'}
            </Text>
          </Pressable>
        </View>
      </View>
      {screenShareUnavailable && screenShareUnavailableReason ? (
        <Text accessibilityLiveRegion="polite" style={[typography?.caption, { color: colors.textSecondary }]}>{screenShareUnavailableReason}</Text>
      ) : null}
      {screenSharing ? (
        <View accessibilityLiveRegion="polite" style={{ borderRadius: 14, padding: 10, backgroundColor: colors.primary, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Ionicons name="radio-button-on" size={13} color={colors.onPrimary} />
          <Text style={[typography?.small, { color: colors.onPrimary, fontWeight: '800', flex: 1 }]}>You are sharing your screen with everyone in this call.</Text>
        </View>
      ) : null}
      {presentationPending || presentedFile ? (
        <View style={{ borderRadius: 18, borderWidth: 1, borderColor: colors.accent || colors.primary, backgroundColor: colors.surfaceAlt, padding: 12, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, flex: 1 }}>
              <Ionicons name="easel-outline" size={17} color={colors.accent || colors.primary} />
              <Text style={[typography?.small, { color: colors.textPrimary, fontWeight: '900' }]}>NOW PRESENTING</Text>
            </View>
            <Pressable onPress={onClosePresentation} accessibilityRole="button" accessibilityLabel="Stop presenting this file to everyone" style={{ minHeight: 36, paddingHorizontal: 10, borderRadius: 11, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={[typography?.caption, { color: colors.textPrimary, fontWeight: '800' }]}>Stop</Text>
            </Pressable>
          </View>
          {presentedFile ? (
            <>
              {isImage(presentedFile.mimeType) ? (
                <Image source={{ uri: presentedFile.uri }} style={{ width: '100%', height: 190, borderRadius: 12, backgroundColor: colors.surface }} resizeMode="contain" />
              ) : (
                <View style={{ minHeight: 118, borderRadius: 12, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', gap: 7, padding: 12 }}>
                  <Ionicons name="document-text-outline" size={34} color={colors.accent || colors.primary} />
                  <Text numberOfLines={2} style={[typography?.bodyStrong, { color: colors.textPrimary, textAlign: 'center' }]}>{presentedFile.name}</Text>
                  <Text style={[typography?.caption, { color: colors.textSecondary }]}>Shared with everyone · {formatBytes(presentedFile.size)}</Text>
                </View>
              )}
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <Text numberOfLines={1} style={[typography?.caption, { color: colors.textSecondary, flex: 1 }]}>Presented by {presentedFile.sharedBy}</Text>
                <Pressable onPress={() => onOpenFile?.(presentedFile)} accessibilityRole="button" accessibilityLabel={`Open presented file ${presentedFile.name}`} style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={[typography?.small, { color: colors.onPrimary, fontWeight: '800' }]}>Open file</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <Text style={[typography?.small, { color: colors.textSecondary }]}>Receiving the presentation file from the room. If you joined after it was shared, ask the presenter to resend it.</Text>
          )}
        </View>
      ) : null}
      {transfer ? (
        <View accessibilityLiveRegion="polite" style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text numberOfLines={1} style={[typography?.small, { color: colors.textPrimary, flex: 1 }]}>{transfer.direction === 'send' ? 'Sending' : 'Receiving'} · {transfer.name}</Text>
            <Text style={[typography?.small, { color: colors.textSecondary }]}>{Math.round(transfer.progress * 100)}%</Text>
          </View>
          <View style={{ height: 5, borderRadius: 5, backgroundColor: colors.border, overflow: 'hidden' }}>
            <View style={{ height: 5, width: `${Math.round(transfer.progress * 100)}%`, borderRadius: 5, backgroundColor: colors.accent || colors.primary }} />
          </View>
        </View>
      ) : null}
      <Modal
        visible={confirmScreenShare}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmScreenShare(false)}
      >
        <View style={{ flex: 1, backgroundColor: 'rgba(3,6,18,0.78)', justifyContent: 'center', alignItems: 'center', padding: 20 }}>
          <View accessibilityViewIsModal style={{ width: '100%', maxWidth: 420, borderRadius: 22, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 20, gap: 12 }}>
            <View style={{ width: 46, height: 46, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt }}>
              <Ionicons name="desktop-outline" size={23} color={colors.accent || colors.primary} />
            </View>
            <Text style={[typography?.bodyStrong, { color: colors.textPrimary, fontSize: 18 }]}>Share your screen?</Text>
            <Text style={[typography?.small, { color: colors.textSecondary, lineHeight: 21 }]}>
              Everyone in this call, including you, will see the shared screen. Hide private notifications and sensitive information first. You can stop sharing at any time.
              {Platform.OS === 'ios' ? ' iPhone in-app sharing captures ZannyChat while it is open.' : ''}
            </Text>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: 9, marginTop: 4 }}>
              <Pressable onPress={() => setConfirmScreenShare(false)} accessibilityRole="button" style={{ minHeight: 46, paddingHorizontal: 14, borderRadius: 13, borderWidth: 1, borderColor: colors.border, justifyContent: 'center' }}>
                <Text style={[typography?.small, { color: colors.textPrimary, fontWeight: '800' }]}>Not now</Text>
              </Pressable>
              <Pressable
                onPress={() => { setConfirmScreenShare(false); onToggleScreenShare?.(); }}
                accessibilityRole="button"
                accessibilityLabel="Confirm and start sharing your screen"
                style={{ minHeight: 46, paddingHorizontal: 16, borderRadius: 13, backgroundColor: colors.primary, justifyContent: 'center' }}
              >
                <Text style={[typography?.small, { color: colors.onPrimary, fontWeight: '900' }]}>Start sharing</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      {sharedFiles.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 9, paddingVertical: 2 }}>
          {sharedFiles.map((entry) => (
            <Pressable
              key={entry.id}
              onPress={() => onPresentFile && onPresentFile(entry)}
              accessibilityRole="button"
              accessibilityLabel={`Present ${entry.name} to everyone, shared by ${entry.sharedBy}`}
              style={({ pressed }) => ({
                width: 172, minHeight: 76, borderRadius: 14, borderWidth: 1,
                borderColor: colors.border, backgroundColor: colors.surfaceAlt,
                padding: 9, flexDirection: 'row', alignItems: 'center', gap: 9,
                opacity: pressed ? 0.78 : 1,
              })}
            >
              {isImage(entry.mimeType) ? (
                <Image source={{ uri: entry.uri }} style={{ width: 48, height: 54, borderRadius: 9, backgroundColor: colors.surface }} resizeMode="cover" />
              ) : (
                <View style={{ width: 48, height: 54, borderRadius: 9, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}>
                  <Ionicons name="document-text-outline" size={24} color={colors.accent || colors.primary} />
                </View>
              )}
              <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                <Text numberOfLines={2} style={[typography?.small, { color: colors.textPrimary, fontWeight: '700' }]}>{entry.name}</Text>
                <Text numberOfLines={1} style={[typography?.caption, { color: colors.textSecondary }]}>{entry.sharedBy} · {formatBytes(entry.size)}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}
