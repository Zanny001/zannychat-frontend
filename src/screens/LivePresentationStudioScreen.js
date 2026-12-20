import React, { useState } from 'react';
import { ActivityIndicator, Image, Linking, Platform, SafeAreaView, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import * as Sharing from 'expo-sharing';
import { useTheme } from '../theme/ThemeContext';

const PRESENTATION_TYPES = [
  'application/pdf',
  'image/*',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.ms-powerpoint',
];
function isImage(asset) {
  return String(asset?.mimeType || '').startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(asset?.name || '');
}
function isDeckImage(asset) {
  const mime = String(asset?.mimeType || '').toLowerCase();
  return ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mime) || /\\.(png|jpe?g|webp|gif)$/i.test(asset?.name || '');
}
function fileSize(value) {
  const size = Number(value);
  if (!Number.isFinite(size) || size <= 0) return 'Size unavailable';
  return size >= 1024 * 1024 ? (size / (1024 * 1024)).toFixed(1) + ' MB' : Math.ceil(size / 1024) + ' KB';
}
export default function LivePresentationStudioScreen({ navigation, route }) {
  const { colors, typography } = useTheme();
  const streamId = route?.params?.streamId || null;
  const screenShareEnabled = route?.params?.screenShareEnabled === true;
  const [asset, setAsset] = useState(null);
  const [imageDeck, setImageDeck] = useState([]);
  const [deckIndex, setDeckIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const canPresent = Boolean(streamId && screenShareEnabled);
  const activeDeckImage = imageDeck[deckIndex] || null;
  const deckSize = imageDeck.reduce((sum, item) => sum + (Number(item.size) || 0), 0);

  const chooseFile = async () => {
    if (!canPresent || busy) return;
    setBusy(true); setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: Platform.OS === 'ios' ? ['image/*'] : PRESENTATION_TYPES,
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (!result.canceled && result.assets?.[0]) { setAsset(result.assets[0]); setImageDeck([]); setDeckIndex(0); }
    } catch (err) {
      setError(err?.message || 'The presentation file could not be opened.');
    } finally {
      setBusy(false);
    }
  };

  const chooseImageDeck = async () => {
    if (!canPresent || busy) return;
    setBusy(true); setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['image/png', 'image/jpeg', 'image/webp', 'image/gif'],
        copyToCacheDirectory: true,
        multiple: true,
      });
      if (!result.canceled) {
        const selected = (result.assets || []).filter(isDeckImage);
        const accepted = selected.filter((item) => !Number.isFinite(Number(item.size)) || Number(item.size) <= 20 * 1024 * 1024).slice(0, 20);
        if (!accepted.length) {
          setError('Choose up to 20 PNG, JPG, WebP or GIF images, each no larger than 20 MB.');
        } else {
          setAsset(null); setImageDeck(accepted); setDeckIndex(0);
          if (accepted.length < selected.length) setError('Only PNG, JPG, WebP or GIF images up to 20 MB are supported, with a 20-slide maximum. Unsupported or excess files were not added.');
        }
      }
    } catch (err) {
      setError(err?.message || 'The image deck could not be opened.');
    } finally {
      setBusy(false);
    }
  };

  const openExternalViewer = async () => {
    if (!asset || busy) return;
    setBusy(true); setError('');
    try {
      if (Platform.OS === 'web') {
        await Linking.openURL(asset.uri);
      } else if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(asset.uri, {
          mimeType: asset.mimeType || 'application/octet-stream',
          dialogTitle: 'Open this LIVE presentation',
        });
      } else {
        await Linking.openURL(asset.uri);
      }
    } catch (err) {
      setError(err?.message || 'No compatible presentation viewer could open this file.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 36, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Return to LIVE room" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={colors.textPrimary} /></TouchableOpacity>
          <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontSize: 25, fontWeight: '900' }}>Presentation Studio</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>Present your screen without uploading private files.</Text></View>
        </View>

        <View style={{ padding: 18, borderRadius: 22, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.surface }}>
          <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '900', letterSpacing: 1.4 }}>LIVE PRESENTATION MODE</Text>
          <Text style={{ color: colors.textPrimary, fontSize: 21, fontWeight: '900', marginTop: 8 }}>Your content. Your control.</Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 21, marginTop: 7 }}>Choose a local image, PDF or slide deck. Images preview inside this studio. On iOS, image-only presentation is supported while full-device capture and external document viewers remain gated.</Text>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
            {(Platform.OS === 'ios' ? ['Images · iOS'] : ['PDF', 'PPT / PPTX', 'Images']).map((label) => <View key={label} style={{ paddingHorizontal: 10, paddingVertical: 7, borderRadius: 10, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border }}><Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '800' }}>{label}</Text></View>)}
          </View>
        </View>

        {Platform.OS === 'ios' ? (
          <View style={{ padding: 16, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
            <Text style={{ color: colors.textPrimary, fontWeight: '900' }}>iOS app-only sharing</Text>
            <Text style={{ color: colors.textSecondary, lineHeight: 20, marginTop: 6 }}>iOS can share the ZannyChat app while it is on screen. Choose an image to present inside this studio. Full-device sharing and showing other apps or PDF viewers require the separate ReplayKit broadcast extension and are not enabled yet.</Text>
          </View>
        ) : null}
        {!streamId ? (
          <View style={{ padding: 16, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
            <Text style={{ color: colors.textPrimary, fontWeight: '900' }}>Open this studio from an active LIVE</Text>
            <Text style={{ color: colors.textSecondary, lineHeight: 20, marginTop: 6 }}>Join or start a LIVE broadcast, enable screen sharing, then open Presentation Studio from the room menu.</Text>
            <TouchableOpacity onPress={() => navigation.navigate('LivePreflight')} accessibilityRole="button" accessibilityLabel="Prepare a LIVE broadcast" style={{ minHeight: 46, marginTop: 12, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.onPrimary || '#FFFFFF', fontWeight: '900' }}>Prepare a LIVE</Text></TouchableOpacity>
          </View>
        ) : !screenShareEnabled ? (
          <View style={{ padding: 16, borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
            <Text style={{ color: colors.textPrimary, fontWeight: '900' }}>Start screen sharing first</Text>
            <Text style={{ color: colors.textSecondary, lineHeight: 20, marginTop: 6 }}>Return to the LIVE room, open its menu and choose Share screen. Then reopen Presentation Studio. The audience will only see your content after the platform confirms screen capture.</Text>
            <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Return to LIVE and start screen sharing" style={{ minHeight: 46, marginTop: 12, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.onPrimary || '#FFFFFF', fontWeight: '900' }}>Return to LIVE room</Text></TouchableOpacity>
          </View>
        ) : (
          <View style={{ gap: 12 }}>
            <View style={{ padding: 13, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.primary, flexDirection: 'row', alignItems: 'center', gap: 9 }}>
              <Ionicons name="radio-outline" size={18} color={colors.primary} />
              <Text style={{ color: colors.textPrimary, fontWeight: '800', flex: 1 }}>Screen sharing is active for this LIVE session.</Text>
            </View>
            <View style={{ gap: 9 }}>
              <TouchableOpacity onPress={chooseFile} disabled={busy} accessibilityRole="button" accessibilityLabel="Choose a presentation file" style={{ minHeight: 52, borderRadius: 15, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 9, opacity: busy ? 0.6 : 1 }}>
                {busy ? <ActivityIndicator color={colors.onPrimary || '#FFFFFF'} /> : <Ionicons name="folder-open-outline" size={19} color={colors.onPrimary || '#FFFFFF'} />}
                <Text style={{ color: colors.onPrimary || '#FFFFFF', fontWeight: '900' }}>Choose presentation file</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={chooseImageDeck} disabled={busy} accessibilityRole="button" accessibilityLabel="Choose a multi-image presentation deck" style={{ minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: colors.primary, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, opacity: busy ? 0.6 : 1 }}>
                <Ionicons name="albums-outline" size={18} color={colors.primary} />
                <Text style={{ color: colors.primary, fontWeight: '900' }}>Choose image deck · up to 20 slides</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {error ? <Text accessibilityRole="alert" style={{ color: colors.danger || '#D65A72' }}>{error}</Text> : null}

        {asset || imageDeck.length > 0 ? (
          <View style={{ borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' }}>
            <View style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name={imageDeck.length || isImage(asset) ? 'image-outline' : 'document-text-outline'} size={22} color={colors.primary} />
              <View style={{ flex: 1 }}><Text numberOfLines={1} style={{ color: colors.textPrimary, fontWeight: '900' }}>{imageDeck.length ? imageDeck.length + ' image slides' : (asset?.name || 'Presentation file')}</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>{fileSize(imageDeck.length ? deckSize : asset?.size)} · Local device file</Text></View>
              <TouchableOpacity onPress={() => { setAsset(null); setImageDeck([]); setDeckIndex(0); }} accessibilityRole="button" accessibilityLabel="Remove selected presentation" style={{ width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}><Ionicons name="close" size={18} color={colors.textSecondary} /></TouchableOpacity>
            </View>
            {imageDeck.length > 0 && activeDeckImage ? (
              <View>
                <Image source={{ uri: activeDeckImage.uri }} resizeMode="contain" accessibilityLabel={'Presentation slide ' + (deckIndex + 1) + ' of ' + imageDeck.length} style={{ width: '100%', height: 420, backgroundColor: '#070812' }} />
                <View style={{ padding: 12, borderTopWidth: 1, borderTopColor: colors.border, gap: 10 }}>
                  <Text accessibilityLiveRegion="polite" style={{ color: colors.textSecondary, fontWeight: '800', textAlign: 'center' }}>Slide {deckIndex + 1} of {imageDeck.length} · visible to the LIVE audience</Text>
                  <View style={{ flexDirection: 'row', gap: 9 }}>
                    <TouchableOpacity onPress={() => setDeckIndex((current) => Math.max(0, current - 1))} disabled={deckIndex === 0} accessibilityRole="button" accessibilityLabel="Show previous presentation slide" accessibilityState={{ disabled: deckIndex === 0 }} style={{ flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', opacity: deckIndex === 0 ? 0.4 : 1 }}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>Previous</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => setDeckIndex((current) => Math.min(imageDeck.length - 1, current + 1))} disabled={deckIndex === imageDeck.length - 1} accessibilityRole="button" accessibilityLabel="Show next presentation slide" accessibilityState={{ disabled: deckIndex === imageDeck.length - 1 }} style={{ flex: 1, minHeight: 44, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: deckIndex === imageDeck.length - 1 ? 0.4 : 1 }}><Text style={{ color: colors.onPrimary || '#FFFFFF', fontWeight: '900' }}>Next slide</Text></TouchableOpacity>
                  </View>
                </View>
              </View>
            ) : asset && isImage(asset) ? <Image source={{ uri: asset.uri }} resizeMode="contain" accessibilityLabel="Selected presentation image preview" style={{ width: '100%', height: 420, backgroundColor: '#070812' }} /> : (
              <View style={{ padding: 22, alignItems: 'center', gap: 8 }}>
                <Ionicons name="documents-outline" size={42} color={colors.primary} />
                <Text style={{ color: colors.textPrimary, fontWeight: '900', textAlign: 'center' }}>Open in a compatible viewer</Text>
                <Text style={{ color: colors.textSecondary, textAlign: 'center', lineHeight: 20 }}>PDF and slide files are kept on your device. Choose a viewer from the system share sheet; confirm the shared window or tab is visible to your LIVE audience.</Text>
                <TouchableOpacity onPress={openExternalViewer} disabled={busy} accessibilityRole="button" accessibilityLabel="Open presentation in a compatible viewer" style={{ minHeight: 46, paddingHorizontal: 18, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 6 }}><Text style={{ color: colors.onPrimary || '#FFFFFF', fontWeight: '900' }}>{busy ? 'Opening…' : 'Open presentation'}</Text></TouchableOpacity>
              </View>
            )}
            <View style={{ padding: 13, borderTopWidth: 1, borderTopColor: colors.border }}><Text style={{ color: colors.textSecondary, fontSize: 12, lineHeight: 18 }}>Files remain on-device; this workflow does not upload them to ZannyChat storage. The presenter controls change the visible slide for the LIVE audience through the active screen-share track. Stop sharing in the LIVE room when the presentation ends.</Text></View>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}