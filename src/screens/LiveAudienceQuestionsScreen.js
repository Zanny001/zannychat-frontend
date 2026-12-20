import React, { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { getLiveQuestions, askLiveQuestion, updateLiveQuestion, deleteLiveQuestion } from '../services/liveInteractionService';
import { useTheme } from '../theme/ThemeContext';

function Surface({ children, colors, style }) {
  return <View style={[{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 15 }, style]}>{children}</View>;
}
function Action({ label, onPress, colors, disabled = false, secondary = false }) {
  return <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} style={{ minHeight: 44, paddingHorizontal: 13, borderRadius: 12, backgroundColor: secondary ? colors.background : colors.primary, borderWidth: secondary ? 1 : 0, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}><Text style={{ color: secondary ? colors.textPrimary : (colors.onPrimary || '#FFFFFF'), fontWeight: '900' }}>{label}</Text></TouchableOpacity>;
}
export default function LiveAudienceQuestionsScreen({ navigation, route }) {
  const { colors, typography } = useTheme();
  const streamId = route?.params?.streamId || null;
  const [questions, setQuestions] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [canAsk, setCanAsk] = useState(false);
  const [draft, setDraft] = useState('');
  const [answers, setAnswers] = useState({});
  const [loading, setLoading] = useState(Boolean(streamId));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const loadingRef = useRef(false);

  const load = useCallback(async (silent = false) => {
    if (!streamId) { setLoading(false); return; }
    if (loadingRef.current) return;
    loadingRef.current = true;
    if (!silent) setLoading(true);
    setError('');
    try {
      const result = await getLiveQuestions(streamId);
      setQuestions(Array.isArray(result?.questions) ? result.questions : []);
      setCanManage(result?.canManage === true);
      setCanAsk(result?.canAsk === true);
    } catch (err) { setError(err?.message || 'LIVE questions are temporarily unavailable.'); }
    finally {
      if (!silent) setLoading(false);
      loadingRef.current = false;
    }
  }, [streamId]);
  useFocusEffect(useCallback(() => {
    load();
    const refresh = setInterval(() => load(true), 10000);
    return () => clearInterval(refresh);
  }, [load]));

  const ask = async () => {
    const question = draft.trim();
    if (!question || question.length > 500 || busy) return;
    setBusy('ask'); setError(''); setNotice('');
    try {
      await askLiveQuestion(streamId, question);
      setDraft(''); setNotice('Your question has been sent to the host and moderators.'); await load();
    } catch (err) { setError(err?.message || 'Your question could not be sent.'); }
    finally { setBusy(''); }
  };
  const update = async (item, patch, key) => {
    if (busy) return;
    setBusy(key); setError(''); setNotice('');
    try {
      await updateLiveQuestion(item.id, patch);
      setNotice(patch.pinned === undefined ? 'The host response has been updated.' : (patch.pinned ? 'Question pinned.' : 'Question unpinned.'));
      await load();
    } catch (err) { setError(err?.message || 'The question could not be updated.'); }
    finally { setBusy(''); }
  };
  const remove = async (item) => {
    if (busy) return;
    setBusy('delete:' + item.id); setError(''); setNotice('');
    try {
      await deleteLiveQuestion(item.id);
      setNotice('Question removed.'); await load();
    } catch (err) { setError(err?.message || 'The question could not be removed.'); }
    finally { setBusy(''); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 38, gap: 14 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 11 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Return to audience interaction" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={colors.textPrimary} /></TouchableOpacity>
          <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontSize: 24, fontWeight: '900' }}>Audience Q&A</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>Questions, host answers and featured topics.</Text></View>
          <TouchableOpacity onPress={load} accessibilityRole="button" accessibilityLabel="Refresh audience questions" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="refresh" size={19} color={colors.primary} /></TouchableOpacity>
        </View>
        {!streamId ? <Surface colors={colors}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>Open from an active LIVE room</Text><Text style={{ color: colors.textSecondary, marginTop: 6, lineHeight: 20 }}>Audience Q&A is attached to a specific broadcast. Open this centre from the room menu.</Text></Surface> : null}
        {error ? <Surface colors={colors}><Text accessibilityRole="alert" style={{ color: colors.danger || '#D65A72' }}>{error}</Text><Action label="Try again" onPress={load} colors={colors} secondary /></Surface> : null}
        {notice ? <Surface colors={colors}><Text style={{ color: colors.primary, fontWeight: '800' }}>{notice}</Text></Surface> : null}
        {canAsk ? <Surface colors={colors} style={{ borderColor: colors.primary }}>
          <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '900', letterSpacing: 1.2 }}>ASK THE HOST</Text>
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '900', marginTop: 5 }}>What would you like to know?</Text>
          <TextInput value={draft} onChangeText={setDraft} maxLength={500} multiline placeholder="Write a thoughtful question…" placeholderTextColor={colors.textSecondary} accessibilityLabel="Your LIVE question" style={{ minHeight: 88, marginTop: 11, padding: 13, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.textPrimary, textAlignVertical: 'top' }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 9 }}><Text style={[typography.caption, { color: colors.textSecondary }]}>{draft.length}/500 · Up to 5 open questions per session</Text><Action label={busy === 'ask' ? 'Sending…' : 'Send question'} onPress={ask} colors={colors} disabled={!draft.trim() || Boolean(busy)} /></View>
        </Surface> : streamId ? <Surface colors={colors}><Text style={{ color: colors.textSecondary, lineHeight: 20 }}>Join the LIVE room to submit a question. You can still read questions and host answers.</Text></Surface> : null}
        {loading ? <View style={{ padding: 30, alignItems: 'center' }}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.textSecondary, marginTop: 8 }}>Loading audience questions…</Text></View>
          : questions.length === 0 && streamId ? <Surface colors={colors}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>No questions yet</Text><Text style={{ color: colors.textSecondary, marginTop: 5 }}>Audience questions will appear here for the host and moderators.</Text></Surface>
          : questions.map((item) => <Surface key={item.id} colors={colors} style={item.pinned ? { borderColor: colors.primary } : null}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ color: colors.textPrimary, fontWeight: '900', flex: 1, lineHeight: 21 }}>{item.question}</Text>{item.pinned ? <Ionicons name="pin" size={17} color={colors.primary} /> : null}</View>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 7 }]}>{item.status === 'answered' ? 'ANSWERED' : 'OPEN'} · {new Date(item.createdAt).toLocaleTimeString()}</Text>
            {item.answer ? <View style={{ marginTop: 11, padding: 12, borderRadius: 12, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border }}><Text style={{ color: colors.primary, fontWeight: '900', fontSize: 11 }}>HOST RESPONSE</Text><Text selectable style={{ color: colors.textPrimary, lineHeight: 21, marginTop: 5 }}>{item.answer}</Text></View> : null}
            {canManage ? <View style={{ gap: 8, marginTop: 12 }}>
              <TextInput value={answers[item.id] ?? item.answer ?? ''} onChangeText={(value) => setAnswers((current) => ({ ...current, [item.id]: value }))} maxLength={1000} multiline placeholder="Write a host response…" placeholderTextColor={colors.textSecondary} accessibilityLabel={'Answer question: ' + item.question} style={{ minHeight: 70, padding: 11, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.textPrimary, textAlignVertical: 'top' }} />
              <View style={{ flexDirection: 'row', gap: 8 }}><View style={{ flex: 1 }}><Action label="Save answer" onPress={() => update(item, { answer: answers[item.id] ?? item.answer ?? '' }, 'answer:' + item.id)} colors={colors} disabled={Boolean(busy)} /></View><View style={{ flex: 1 }}><Action label={item.pinned ? 'Unpin' : 'Pin'} onPress={() => update(item, { pinned: !item.pinned }, 'pin:' + item.id)} colors={colors} secondary disabled={Boolean(busy)} /></View></View>
              <Action label="Remove question" onPress={() => remove(item)} colors={colors} secondary disabled={Boolean(busy)} />
            </View> : null}
          </Surface>)}
      </ScrollView>
    </SafeAreaView>
  );
}
