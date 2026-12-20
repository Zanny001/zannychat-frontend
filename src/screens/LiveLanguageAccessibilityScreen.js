import React, { useCallback, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { getLiveTranslationStatus, translateLiveTextSegment } from '../services/liveEconomyService';

function Surface({ children, colors }) {
  return <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 16 }}>{children}</View>;
}
export default function LiveLanguageAccessibilityScreen({ navigation, route }) {
  const { colors, typography } = useTheme();
  const streamId = route?.params?.streamId || null;
  const [status, setStatus] = useState(null);
  const [sourceText, setSourceText] = useState('');
  const [targetLanguage, setTargetLanguage] = useState('English');
  const [translated, setTranslated] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try { setStatus(await getLiveTranslationStatus()); }
    catch (err) { setError(err?.message || 'Language services are temporarily unavailable.'); }
    finally { setLoading(false); }
  }, []);
  useFocusEffect(useCallback(() => { load(); return undefined; }, [load]));
  const translate = async () => {
    if (!streamId || !sourceText.trim() || !targetLanguage.trim() || busy) return;
    setBusy(true); setError(''); setTranslated('');
    try {
      const result = await translateLiveTextSegment({ streamId, text: sourceText.trim(), targetLanguage: targetLanguage.trim() });
      setTranslated(result?.translated || '');
    } catch (err) { setError(err?.message || 'This text segment could not be translated.'); }
    finally { setBusy(false); }
  };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 34, gap: 15 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Go back" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={colors.textPrimary} /></TouchableOpacity>
          <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontSize: 24, fontWeight: '900' }}>Accessibility & Language</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>Clearer, more inclusive LIVE experiences.</Text></View>
        </View>
        <Surface colors={colors}>
          <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '900', letterSpacing: 1.3 }}>LIVE LANGUAGE SERVICES</Text>
          {loading ? <View style={{ padding: 18, alignItems: 'center' }}><ActivityIndicator color={colors.primary} /></View>
            : <><View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}><Text style={{ color: colors.textSecondary }}>Text translation</Text><Text style={{ color: status?.translation ? (colors.success || colors.primary) : colors.textSecondary, fontWeight: '900' }}>{status?.translation ? 'Available' : 'Unavailable'}</Text></View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 9 }}><Text style={{ color: colors.textSecondary }}>Automatic transcription</Text><Text style={{ color: colors.textSecondary, fontWeight: '900' }}>{status?.transcription ? 'Available' : 'Not enabled'}</Text></View>
              <Text style={{ color: colors.textSecondary, lineHeight: 20, marginTop: 12 }}>{status?.notice || 'Language capability status is supplied by the LIVE service.'}</Text></>}
          {error ? <Text accessibilityRole="alert" style={{ color: colors.danger || '#D65A72', marginTop: 10 }}>{error}</Text> : null}
        </Surface>
        <Surface colors={colors}>
          <Text style={{ color: colors.textPrimary, fontWeight: '900', fontSize: 17 }}>Translate a LIVE text segment</Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 20, marginTop: 5 }}>Translation is on-demand for text you provide. It does not listen to the room or create a stored transcript.</Text>
          <TextInput value={targetLanguage} onChangeText={setTargetLanguage} placeholder="Target language" placeholderTextColor={colors.textSecondary} accessibilityLabel="Target language" style={{ minHeight: 48, marginTop: 13, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.textPrimary, paddingHorizontal: 13 }} />
          <TextInput value={sourceText} onChangeText={setSourceText} multiline placeholder="Paste or type a text segment…" placeholderTextColor={colors.textSecondary} accessibilityLabel="Text segment to translate" style={{ minHeight: 112, marginTop: 10, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.textPrimary, padding: 13, textAlignVertical: 'top' }} />
          <TouchableOpacity onPress={translate} accessibilityRole="button" accessibilityLabel="Translate LIVE text segment" disabled={!status?.translation || !streamId || !sourceText.trim() || !targetLanguage.trim() || busy} accessibilityRole="button" accessibilityState={{ disabled: !status?.translation || !streamId || !sourceText.trim() || busy }} style={{ minHeight: 48, marginTop: 12, borderRadius: 14, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: !status?.translation || !streamId || !sourceText.trim() || busy ? 0.45 : 1 }}>
            <Text style={{ color: '#FFFFFF', fontWeight: '900' }}>{busy ? 'Translating…' : 'Translate text'}</Text>
          </TouchableOpacity>
          {!streamId ? <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 9 }]}>Join a LIVE session to translate a segment in that room.</Text> : null}
          {translated ? <View accessibilityRole="summary" style={{ marginTop: 14, padding: 14, borderRadius: 14, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Translation</Text><Text selectable style={{ color: colors.textPrimary, lineHeight: 22, marginTop: 7 }}>{translated}</Text></View> : null}
          {error ? <Text accessibilityRole="alert" style={{ color: colors.danger || '#D65A72', marginTop: 10 }}>{error}</Text> : null}
        </Surface>
        <Surface colors={colors}>
          <Text style={{ color: colors.textPrimary, fontWeight: '900' }}>Accessible LIVE controls</Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 21, marginTop: 6 }}>LIVE controls expose screen-reader labels and larger touch targets. Your device's screen reader, display size, contrast and reduced-motion preferences remain respected. You can also review your broadcast defaults.</Text>
          <TouchableOpacity onPress={() => navigation.navigate('LiveSettings')} accessibilityRole="button" accessibilityLabel="Open LIVE settings" style={{ minHeight: 46, marginTop: 12, borderRadius: 13, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.primary, fontWeight: '900' }}>Open LIVE settings</Text></TouchableOpacity>
        </Surface>
      </ScrollView>
    </SafeAreaView>
  );
}