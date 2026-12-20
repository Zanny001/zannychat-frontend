import React, { useCallback, useState } from 'react';
import { ActivityIndicator, SafeAreaView, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { createLivePoll, endLivePoll, getLivePolls, voteLivePoll } from '../services/liveInteractionService';

function Surface({ children, colors, style }) {
  return <View style={[{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 18, padding: 15 }, style]}>{children}</View>;
}
function Action({ label, onPress, colors, disabled = false, secondary = false, accessibilityLabel }) {
  return <TouchableOpacity onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={accessibilityLabel || label} accessibilityState={{ disabled }} style={{ minHeight: 46, paddingHorizontal: 14, borderRadius: 13, backgroundColor: secondary ? colors.surface : colors.primary, borderWidth: secondary ? 1 : 0, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.45 : 1 }}><Text style={{ color: secondary ? colors.textPrimary : (colors.onPrimary || '#FFFFFF'), fontWeight: '900' }}>{label}</Text></TouchableOpacity>;
}
export default function LiveAudienceInteractionScreen({ navigation, route }) {
  const { colors, typography } = useTheme();
  const streamId = route?.params?.streamId || null;
  const [polls, setPolls] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [canVote, setCanVote] = useState(false);
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [kind, setKind] = useState('poll');
  const [correctOptionIndex, setCorrectOptionIndex] = useState(0);
  const [durationSeconds, setDurationSeconds] = useState(120);
  const [loading, setLoading] = useState(Boolean(streamId));
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    if (!streamId) { setLoading(false); return; }
    setLoading(true); setError('');
    try {
      const result = await getLivePolls(streamId);
      setPolls(Array.isArray(result?.polls) ? result.polls : []);
      setCanManage(result?.canManage === true);
      setCanVote(result?.canVote === true);
    } catch (err) { setError(err?.message || 'LIVE audience interactions are temporarily unavailable.'); }
    finally { setLoading(false); }
  }, [streamId]);
  useFocusEffect(useCallback(() => { load(); return undefined; }, [load]));

  const updateOption = (index, value) => setOptions((current) => current.map((item, itemIndex) => itemIndex === index ? value : item));
  const addOption = () => setOptions((current) => current.length < 5 ? [...current, ''] : current);
  const removeOption = (index) => {
    setOptions((current) => current.length > 2 ? current.filter((_, itemIndex) => itemIndex !== index) : current);
    setCorrectOptionIndex((current) => current === index ? 0 : (current > index ? current - 1 : current));
  };

  const submitPoll = async () => {
    const clean = options.map((item) => item.trim());
    if (!question.trim() || question.trim().length > 180 || clean.length < 2 || clean.some((item) => !item || item.length > 60) || (kind === 'quiz' && (!Number.isInteger(correctOptionIndex) || correctOptionIndex < 0 || correctOptionIndex >= clean.length))) {
      setError('Add a question and at least two complete options. Questions allow 180 characters; options allow 60.');
      return;
    }
    setBusy('create'); setError(''); setNotice('');
    try {
      await createLivePoll({ streamId, question: question.trim(), options: clean, durationSeconds, kind, correctOptionIndex: kind === 'quiz' ? correctOptionIndex : undefined });
      setQuestion(''); setOptions(['', '']); setCorrectOptionIndex(0); setNotice(kind === 'quiz' ? 'Your LIVE quiz is active. The correct answer stays hidden until it closes.' : 'Your LIVE poll is now active.');
      await load();
    } catch (err) { setError(err?.message || 'The poll could not be created.'); }
    finally { setBusy(''); }
  };

  const castVote = async (pollId, optionIndex, pollKind = 'poll') => {
    if (busy) return;
    setBusy('vote:' + pollId); setError(''); setNotice('');
    try {
      await voteLivePoll(pollId, optionIndex);
      setNotice(pollKind === 'quiz' ? 'Your quiz answer has been recorded. The answer will be revealed when the quiz closes.' : 'Your vote has been recorded.');
      await load();
    } catch (err) { setError(err?.message || 'Your vote could not be recorded.'); }
    finally { setBusy(''); }
  };

  const closePoll = async (pollId) => {
    if (busy) return;
    setBusy('end:' + pollId); setError(''); setNotice('');
    try {
      await endLivePoll(pollId);
      setNotice('The audience interaction has been closed.');
      await load();
    } catch (err) { setError(err?.message || 'The poll could not be closed.'); }
    finally { setBusy(''); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 36, gap: 15 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button" accessibilityLabel="Return to LIVE room" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="arrow-back" size={20} color={colors.textPrimary} /></TouchableOpacity>
          <View style={{ flex: 1 }}><Text style={{ color: colors.textPrimary, fontSize: 24, fontWeight: '900' }}>Audience Interaction</Text><Text style={[typography.caption, { color: colors.textSecondary, marginTop: 3 }]}>Create polls, run knowledge checks and bring the room into the conversation.</Text></View>
          <TouchableOpacity onPress={load} accessibilityRole="button" accessibilityLabel="Refresh audience polls" style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="refresh" size={19} color={colors.primary} /></TouchableOpacity>
        </View>

        {streamId ? <Surface colors={colors} style={{ borderColor: colors.primary }}>
          <Text style={{ color: colors.textPrimary, fontWeight: '900' }}>Take the conversation further</Text>
          <Text style={{ color: colors.textSecondary, lineHeight: 20, marginTop: 5 }}>Collect audience questions, feature important topics and let the host respond in one place.</Text>
          <TouchableOpacity onPress={() => navigation.navigate('LiveAudienceQuestions', { streamId })} accessibilityRole="button" accessibilityLabel="Open audience Q and A" style={{ minHeight: 46, marginTop: 10, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: colors.onPrimary || '#FFFFFF', fontWeight: '900' }}>Open Audience Q&A</Text></TouchableOpacity>
        </Surface> : null}
        {!streamId ? <Surface colors={colors}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>Open from an active LIVE room</Text><Text style={{ color: colors.textSecondary, lineHeight: 20, marginTop: 5 }}>Audience polls are attached to a specific LIVE session. Return to a room and open Audience Interaction from its menu.</Text></Surface> : null}
        {error ? <Surface colors={colors}><Text accessibilityRole="alert" style={{ color: colors.danger || '#D65A72' }}>{error}</Text></Surface> : null}
        {notice ? <Surface colors={colors}><Text style={{ color: colors.primary, fontWeight: '800' }}>{notice}</Text></Surface> : null}

        {streamId && canManage ? (
          <Surface colors={colors} style={{ borderColor: colors.primary }}>
            <Text style={{ color: colors.primary, fontSize: 11, fontWeight: '900', letterSpacing: 1.3 }}>HOST & MODERATOR TOOLS</Text>
            <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '900', marginTop: 6 }}>Create a room {kind}</Text>
            <Text style={{ color: colors.textSecondary, marginTop: 5, lineHeight: 19 }}>Choose a quick poll or a scored quiz. Quiz answers stay private until the interaction closes.</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
              {['poll', 'quiz'].map((value) => <TouchableOpacity key={value} onPress={() => setKind(value)} accessibilityRole="radio" accessibilityLabel={'Create a ' + value} accessibilityState={{ selected: kind === value }} style={{ flex: 1, minHeight: 42, borderRadius: 12, borderWidth: 1, borderColor: kind === value ? colors.primary : colors.border, backgroundColor: kind === value ? colors.primary : colors.background, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: kind === value ? (colors.onPrimary || '#FFFFFF') : colors.textPrimary, fontWeight: '900', textTransform: 'capitalize' }}>{value === 'quiz' ? 'Knowledge quiz' : 'Quick poll'}</Text></TouchableOpacity>)}
            </View>
            <TextInput value={question} onChangeText={setQuestion} maxLength={180} placeholder={kind === 'quiz' ? 'Ask a knowledge question…' : 'Ask your audience a question…'} placeholderTextColor={colors.textSecondary} accessibilityLabel={kind === 'quiz' ? 'Quiz question' : 'Poll question'} style={{ minHeight: 48, marginTop: 12, borderRadius: 13, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.textPrimary, paddingHorizontal: 13 }} />
            <View style={{ gap: 8, marginTop: 10 }}>
              {options.map((value, index) => <View key={index} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <TextInput value={value} onChangeText={(next) => updateOption(index, next)} maxLength={60} placeholder={(kind === 'quiz' ? 'Answer ' : 'Option ') + (index + 1)} placeholderTextColor={colors.textSecondary} accessibilityLabel={(kind === 'quiz' ? 'Quiz answer ' : 'Poll option ') + (index + 1)} style={{ flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background, color: colors.textPrimary, paddingHorizontal: 12 }} />
                {options.length > 2 ? <TouchableOpacity onPress={() => removeOption(index)} accessibilityRole="button" accessibilityLabel={'Remove ' + (kind === 'quiz' ? 'quiz answer ' : 'poll option ') + (index + 1)} style={{ width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.border }}><Ionicons name="close" size={17} color={colors.textSecondary} /></TouchableOpacity> : null}
              </View>)}
            </View>
            {options.length < 5 ? <TouchableOpacity onPress={addOption} accessibilityRole="button" accessibilityLabel={kind === 'quiz' ? 'Add quiz answer' : 'Add poll option'} style={{ minHeight: 40, justifyContent: 'center', marginTop: 4 }}><Text style={{ color: colors.primary, fontWeight: '900' }}>{kind === 'quiz' ? '+ Add another answer' : '+ Add another option'}</Text></TouchableOpacity> : null}
            {kind === 'quiz' ? <View style={{ marginTop: 12, gap: 8 }}>
              <Text style={{ color: colors.textSecondary, fontWeight: '900' }}>Correct answer · hidden until the quiz closes</Text>
              {options.map((value, index) => <TouchableOpacity key={index} onPress={() => setCorrectOptionIndex(index)} accessibilityRole="radio" accessibilityLabel={'Set ' + (value.trim() || ('answer ' + (index + 1))) + ' as the correct answer'} accessibilityState={{ selected: correctOptionIndex === index }} style={{ minHeight: 42, paddingHorizontal: 12, borderRadius: 12, borderWidth: 1, borderColor: correctOptionIndex === index ? colors.primary : colors.border, backgroundColor: correctOptionIndex === index ? colors.primary + '18' : colors.background, flexDirection: 'row', alignItems: 'center', gap: 9 }}><Ionicons name={correctOptionIndex === index ? 'radio-button-on' : 'radio-button-off'} size={18} color={correctOptionIndex === index ? colors.primary : colors.textSecondary} /><Text style={{ color: colors.textPrimary, fontWeight: '800' }}>{value.trim() || ('Answer ' + (index + 1))}</Text></TouchableOpacity>)}
            </View> : null}
            <Text style={{ color: colors.textSecondary, fontWeight: '800', marginTop: 12 }}>{kind === 'quiz' ? 'Quiz duration' : 'Poll duration'}</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              {[60, 120, 300].map((value) => <TouchableOpacity key={value} onPress={() => setDurationSeconds(value)} accessibilityRole="button" accessibilityLabel={'Set poll duration to ' + value + ' seconds'} accessibilityState={{ selected: durationSeconds === value }} style={{ flex: 1, minHeight: 40, borderRadius: 12, borderWidth: 1, borderColor: durationSeconds === value ? colors.primary : colors.border, backgroundColor: durationSeconds === value ? colors.primary : colors.background, alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: durationSeconds === value ? (colors.onPrimary || '#FFFFFF') : colors.textPrimary, fontWeight: '900' }}>{value / 60} min</Text></TouchableOpacity>)}
            </View>
            <View style={{ marginTop: 13 }}><Action label={busy === 'create' ? (kind === 'quiz' ? 'Creating quiz…' : 'Creating poll…') : (kind === 'quiz' ? 'Publish LIVE quiz' : 'Publish LIVE poll')} onPress={submitPoll} colors={colors} disabled={Boolean(busy) || !question.trim() || options.some((item) => !item.trim())} /></View>
          </Surface>
        ) : null}

        {streamId && !canVote && !canManage ? <Surface colors={colors}><Text style={{ color: colors.textSecondary }}>Join the LIVE room to vote in polls or answer quizzes. You can still view published results here.</Text></Surface> : null}

        {loading ? <View style={{ padding: 30, alignItems: 'center' }}><ActivityIndicator color={colors.primary} /><Text style={{ color: colors.textSecondary, marginTop: 9 }}>Loading audience polls…</Text></View>
          : streamId && polls.length === 0 ? <Surface colors={colors}><Text style={{ color: colors.textPrimary, fontWeight: '900' }}>No polls or quizzes yet</Text><Text style={{ color: colors.textSecondary, marginTop: 5 }}>When the host or a moderator publishes a poll or quiz, it will appear here.</Text></Surface>
          : polls.map((poll) => {
            const counts = Array.isArray(poll.counts) ? poll.counts : [];
            const total = Number(poll.totalVotes || 0);
            const voted = poll.myVote !== null && poll.myVote !== undefined;
            const active = poll.status === 'active';
            const isQuiz = poll.kind === 'quiz';
            return <Surface key={poll.id} colors={colors}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <Text style={{ color: colors.textPrimary, fontWeight: '900', flex: 1 }}>{poll.question}</Text>
                <Text style={{ color: active ? colors.primary : colors.textSecondary, fontSize: 11, fontWeight: '900' }}>{isQuiz ? 'QUIZ' : 'POLL'} · {active ? 'LIVE' : 'CLOSED'}</Text>
              </View>
              <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 5 }]}>{total.toLocaleString()} votes · ends {new Date(poll.endsAt).toLocaleTimeString()}</Text>
              <View style={{ gap: 10, marginTop: 13 }}>
                {poll.options.map((option, index) => {
                  const count = Number(counts[index] || 0);
                  const percent = total > 0 ? Math.round((count / total) * 100) : 0;
                  const canSelect = active && canVote && !voted;
                  return <View key={index} style={{ gap: 5 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <Text style={{ color: isQuiz && !active && poll.correctOptionIndex === index ? colors.primary : colors.textPrimary, fontWeight: isQuiz && !active && poll.correctOptionIndex === index ? '900' : '500', flex: 1 }}>{isQuiz && !active && poll.correctOptionIndex === index ? '✓ ' : ''}{option}</Text>
                      <Text style={{ color: colors.textSecondary, fontWeight: '800' }}>{percent}% · {count}</Text>
                    </View>
                    <View style={{ height: 8, borderRadius: 8, backgroundColor: colors.background, overflow: 'hidden' }}><View style={{ width: percent + '%', height: 8, borderRadius: 8, backgroundColor: colors.primary }} /></View>
                    {canSelect ? <TouchableOpacity onPress={() => castVote(poll.id, index, poll.kind)} disabled={Boolean(busy)} accessibilityRole="button" accessibilityLabel={'Vote for ' + option} style={{ minHeight: 38, borderRadius: 11, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.45 : 1 }}><Text style={{ color: colors.primary, fontWeight: '900' }}>{busy === 'vote:' + poll.id ? 'Submitting…' : (isQuiz ? 'Submit answer' : 'Vote for this option')}</Text></TouchableOpacity> : null}
                  </View>;
                })}
              </View>
              {voted ? <Text style={[typography.caption, { color: colors.primary, fontWeight: '800', marginTop: 10 }]}>{isQuiz ? 'Your answer is recorded. The correct answer appears when the quiz closes.' : 'Your vote is recorded. Results are aggregated for the room.'}</Text> : null}
              {isQuiz && !active && Number.isInteger(poll.correctOptionIndex) ? <View style={{ marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.primary }}><Text style={{ color: colors.primary, fontSize: 11, fontWeight: '900' }}>QUIZ ANSWER REVEALED</Text><Text style={{ color: colors.textPrimary, fontWeight: '900', marginTop: 5 }}>{poll.options[poll.correctOptionIndex]}</Text><Text style={{ color: colors.textSecondary, marginTop: 4 }}>{Number(poll.correctAnswerCount || 0).toLocaleString()} correct responses</Text></View> : null}
              {active && canManage ? <View style={{ marginTop: 12 }}><Action label={busy === 'end:' + poll.id ? 'Closing…' : (isQuiz ? 'End quiz' : 'End poll')} onPress={() => closePoll(poll.id)} colors={colors} secondary disabled={Boolean(busy)} /></View> : null}
            </Surface>;
          })}
        <Surface colors={colors}><Text style={{ color: colors.textSecondary, lineHeight: 20 }}>Polls and quizzes are separate from chat messages and financial features. Each joined participant can respond once; the room sees aggregate results, not a list of individual voters. Quiz answer keys remain hidden until the quiz closes.</Text></Surface>
      </ScrollView>
    </SafeAreaView>
  );
}