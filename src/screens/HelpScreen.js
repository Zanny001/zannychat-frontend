import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert, TextInput, Platform } from 'react-native';
import { openExternalUrl } from '../utils/openExternalUrl';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as DocumentPicker from 'expo-document-picker';
import Constants from 'expo-constants';
import { useTheme } from '../theme/ThemeContext';
import Header from '../components/Header';
import GlassCard from '../components/GlassCard';
import { createSupportCase, getSupportCase, listSupportCases, replySupportCase, setSupportCaseState, uploadSupportCaseAttachment, removeSupportCaseAttachment } from '../services/supportService';
import { getCurrentUser } from '../services/api';
import { loadSupportReadState, markSupportCaseRead, hasUnreadSupportActivity } from '../services/supportReadState';

// The third dead Profile row from the audit, now a real screen: a
// small FAQ (the questions a new user actually hits — demo mode, mood
// themes, privacy) plus a real contact affordance.
const FAQ = [
  {
    q: 'Why does the chat list say "DEMO DATA"?',
    a: "ZannyChat isn't connected to its Supabase backend on this device, so it's running on built-in sample conversations. Everything on screen works, but nothing leaves your phone. Connect Supabase (see the README) to go live.",
  },
  {
    q: 'How do the mood themes work?',
    a: 'Every mood is two colors — a warm "signal" color that is always you, and a cool "thread" color that is always them. Pick one in Profile → Appearance & theme; it applies everywhere and is remembered between launches.',
  },
  {
    q: 'Who can read my messages?',
    a: 'Only the people in the conversation can read them through the app — access is enforced at the database row level. Messages are not end-to-end encrypted yet; see Profile → Privacy & security for the plain-spoken version.',
  },
  {
    q: 'What are the AI features?',
    a: 'The ✨ button in a chat summarizes the conversation, and suggested reply chips appear when someone writes to you. Both run on the ZannyChat backend and need it to have an Anthropic API key configured.',
  },
  {
    q: 'How do I block or report someone?',
    a: 'Open the chat, tap ⋮ in the header, and choose Block or Report. You can manage your block list any time in Profile → Privacy & security.',
  },
];

const SUPPORT_CATEGORIES = ['account', 'billing', 'live', 'calls', 'privacy', 'bug', 'other'];
const SUPPORT_CUSTOMER_QUICK_REPLIES = [
  { label: 'Still happening', message: 'The issue is still happening. I can share more details if needed.' },
  { label: 'I’ll try that', message: 'Thank you. I’ll try those steps and update you here.' },
  { label: 'Issue resolved', message: 'That resolved the issue. Thank you for your help.' },
];

export default function HelpScreen({ navigation, route }) {
  const { colors, spacing, typography, layout } = useTheme();
  const [openIndex, setOpenIndex] = useState(null);
  const [faqSearch, setFaqSearch] = useState('');
  const [supportCases, setSupportCases] = useState([]);
  const [showArchivedCases, setShowArchivedCases] = useState(false);
  const [supportLoading, setSupportLoading] = useState(true);
  const [supportError, setSupportError] = useState('');
  const [supportNotice, setSupportNotice] = useState('');
  const [supportUserId, setSupportUserId] = useState(null);
  const [supportReadState, setSupportReadState] = useState({});
  const [showSupportForm, setShowSupportForm] = useState(false);
  const [supportSubject, setSupportSubject] = useState('');
  const [supportCategory, setSupportCategory] = useState('account');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportSubmitting, setSupportSubmitting] = useState(false);
  const [selectedSupportCase, setSelectedSupportCase] = useState(null);
  const [supportMessages, setSupportMessages] = useState([]);
  const [supportReply, setSupportReply] = useState('');
  const [supportReplying, setSupportReplying] = useState(false);
  const [supportAttachmentProgress, setSupportAttachmentProgress] = useState('');
  const [supportDownloadingAttachmentKey, setSupportDownloadingAttachmentKey] = useState('');
  const [supportReplyAttachments, setSupportReplyAttachments] = useState([]);
  const [supportAttachmentPicking, setSupportAttachmentPicking] = useState(false);
  const visibleFaq = FAQ.map((item, index) => ({ item, index })).filter(({ item }) => !faqSearch.trim() || (item.q + ' ' + item.a).toLowerCase().includes(faqSearch.trim().toLowerCase()));
  const version = Constants.expoConfig?.version || '1.0.0';

  const refreshSupportCases = useCallback(async () => {
    setSupportLoading(true);
    try {
      const cases = await listSupportCases({ archived: showArchivedCases });
      setSupportCases(cases);
      setSupportError('');
    } catch (error) {
      setSupportError(error?.message || 'Support requests are temporarily unavailable.');
    } finally {
      setSupportLoading(false);
    }
  }, [showArchivedCases]);

  useEffect(() => { refreshSupportCases(); }, [refreshSupportCases]);

  useEffect(() => {
    let active = true;
    getCurrentUser().then(async (user) => {
      if (!active) return;
      const userId = user?.id || null;
      setSupportUserId(userId);
      const state = await loadSupportReadState(userId);
      if (active) setSupportReadState(state);
    }).catch(() => {
      if (active) setSupportUserId(null);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const caseId = route?.params?.supportCaseId;
    if (!caseId) return undefined;
    let active = true;
    getSupportCase(caseId).then(async (result) => {
      if (!active) return;
      setSelectedSupportCase(result.case);
      setSupportMessages(Array.isArray(result.messages) ? result.messages : []);
      if (supportUserId) setSupportReadState(await markSupportCaseRead(supportUserId, caseId, result.case?.last_activity_at || result.case?.created_at));
    }).catch((error) => {
      if (active) setSupportError(error?.message || 'Could not open the support request from your notification.');
    });
    return () => { active = false; };
  }, [route?.params?.supportCaseId, supportUserId]);

  async function handleCreateSupportCase() {
    const subject = supportSubject.trim();
    const message = supportMessage.trim();
    if (subject.length < 5 || subject.length > 120 || message.length < 10 || message.length > 5000) {
      Alert.alert('A little more detail', 'Use a subject of 5–120 characters and a description of 10–5000 characters.');
      return;
    }
    setSupportSubmitting(true);
    try {
      const result = await createSupportCase({ subject, category: supportCategory, message });
      setSupportSubject('');
      setSupportMessage('');
      setShowSupportForm(false);
      setSupportError('');
      setSupportNotice('Your request #' + result.case.case_number + ' has been received. Loading its acknowledgement…');
      await refreshSupportCases();
      try {
        const detail = await getSupportCase(result.case.case_id);
        setSelectedSupportCase(detail.case);
        setSupportMessages(Array.isArray(detail.messages) ? detail.messages : []);
        if (supportUserId) setSupportReadState(await markSupportCaseRead(supportUserId, result.case.case_id, detail.case?.last_activity_at || detail.case?.created_at));
        const acknowledgementVisible = Array.isArray(detail.messages)
          && detail.messages.some((entry) => entry.author_type === 'system');
        setSupportNotice(acknowledgementVisible
          ? 'Your request has been received. The automated acknowledgement is visible below; a human support officer has not reviewed it yet.'
          : 'Your request #' + result.case.case_number + ' has been received. Open this conversation to follow updates.');
      } catch (_) {
        setSupportNotice('Your request #' + result.case.case_number + ' was created. The conversation could not be loaded just now; open it from My Support Requests to view updates.');
      }
    } catch (error) {
      Alert.alert('Could not create request', error?.message || 'Please try again when your connection is stable.');
    } finally {
      setSupportSubmitting(false);
    }
  }

  async function handleOpenSupportCase(item) {
    if (selectedSupportCase?.case_id !== item.case_id) {
      setSupportReply('');
      setSupportReplyAttachments([]);
    }
    setSelectedSupportCase(item);
    setSupportMessages([]);
    try {
      const result = await getSupportCase(item.case_id);
      setSelectedSupportCase(result.case);
      setSupportMessages(Array.isArray(result.messages) ? result.messages : []);
      if (supportUserId) setSupportReadState(await markSupportCaseRead(supportUserId, item.case_id, result.case?.last_activity_at || result.case?.created_at || item.last_activity_at));
    } catch (error) {
      Alert.alert('Could not open request', error?.message || 'Please try again.');
    }
  }

  async function handleSupportCaseState(action, item) {
    if (!item?.case_id) return;
    const isHide = action === 'hide';
    Alert.alert(
      isHide ? 'Remove archived request?' : action === 'archive' ? 'Archive this request?' : 'Restore this request?',
      isHide
        ? 'This removes the request from your list on this account. ZannyChat retains the support record for service and audit purposes.'
        : action === 'archive'
          ? 'The resolved request will move to your archived support requests. You can restore it later.'
          : 'This request will return to your active support list.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: isHide ? 'Remove' : action === 'archive' ? 'Archive' : 'Continue', style: isHide ? 'destructive' : 'default', onPress: async () => {
          try {
            await setSupportCaseState(item.case_id, action);
            if (selectedSupportCase?.case_id === item.case_id) {
              setSelectedSupportCase(null);
              setSupportMessages([]);
            }
            await refreshSupportCases();
          } catch (error) {
            Alert.alert('Could not update request', error?.message || 'Please try again.');
          }
        } },
      ],
    );
  }

  async function handlePickSupportAttachments() {
    if (!selectedSupportCase || supportAttachmentPicking) return;
    setSupportAttachmentPicking(true);
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
      if (result.canceled) return;
      const picked = Array.isArray(result.assets) ? result.assets : [];
      const combined = [...supportReplyAttachments, ...picked];
      if (combined.length > 5) {
        Alert.alert('Five files at a time', 'A support reply can include up to five attachments.');
        return;
      }
      if (combined.some((asset) => Number(asset.size) > 10 * 1024 * 1024)) {
        Alert.alert('File is too large', 'Each support attachment must be 10 MiB or smaller.');
        return;
      }
      setSupportReplyAttachments(combined);
    } catch (error) {
      Alert.alert('Could not attach file', error?.message || 'Choose the file again and retry.');
    } finally {
      setSupportAttachmentPicking(false);
    }
  }

  async function handleOpenSupportAttachment(attachment) {
    if (!attachment?.signedUrl) return;
    const key = String(attachment.path || attachment.name || '');
    setSupportDownloadingAttachmentKey(key);
    try {
      await openExternalUrl(attachment.signedUrl);
    } catch (_) {
      Alert.alert('Could not open file', 'The secure file link may have expired. Refresh this support request and try again.');
    } finally {
      setSupportDownloadingAttachmentKey('');
    }
  }

  async function handleReplySupportCase() {
    const message = supportReply.trim() || (supportReplyAttachments.length ? 'Shared an attachment.' : '');
    if (!selectedSupportCase || (!message && supportReplyAttachments.length === 0)) return;
    setSupportReplying(true);
    const uploaded = [];
    try {
      if (supportReplyAttachments.length) {
        for (let index = 0; index < supportReplyAttachments.length; index += 1) {
          setSupportAttachmentProgress('Uploading file ' + (index + 1) + ' of ' + supportReplyAttachments.length + '…');
          uploaded.push(await uploadSupportCaseAttachment(selectedSupportCase.case_id, supportReplyAttachments[index]));
        }
      }
      setSupportAttachmentProgress('Sending reply…');
      await replySupportCase(selectedSupportCase.case_id, message, uploaded);
      setSupportReply('');
      setSupportReplyAttachments([]);
      await handleOpenSupportCase(selectedSupportCase);
      await refreshSupportCases();
    } catch (error) {
      await Promise.all(uploaded.map((item) => removeSupportCaseAttachment(item.path).catch(() => false)));
      Alert.alert('Reply not sent', error?.message || 'Please try again.');
    } finally {
      setSupportReplying(false);
      setSupportAttachmentProgress('');
    }
  }

  async function handleContact() {
    const supportEmail = (process.env.EXPO_PUBLIC_SUPPORT_EMAIL || '').trim();
    if (!supportEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)) {
      Alert.alert('Support contact unavailable', 'A support email has not been configured for this build.');
      return;
    }
    try {
      await openExternalUrl(`mailto:${supportEmail}?subject=ZannyChat%20support`);
    } catch (err) {
      Alert.alert('No mail app', 'No email app is set up on this device.');
    }
  }

  return (
    <SafeAreaView edges={['top', 'left', 'right', 'bottom']} style={{ flex: 1, backgroundColor: colors.background }}>
      <Header title="Help" onBack={() => navigation.goBack()} />
      <ScrollView keyboardShouldPersistTaps="handled" keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'} contentContainerStyle={{ padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md, width: '100%', maxWidth: layout.contentMaxWidth, alignSelf: 'center' }}>
        <GlassCard glow contentStyle={{ gap: spacing.md, paddingVertical: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
            <View style={{ width: 56, height: 56, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }}>
              <Ionicons name="sparkles-outline" size={27} color={colors.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text style={[typography.caption, { color: colors.primary, fontWeight: '900', letterSpacing: 1.15 }]}>HERE WHEN YOU NEED US</Text>
              <Text style={[typography.heading, { color: colors.textPrimary, fontSize: 21 }]}>A little help goes a long way.</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>{FAQ.length} quick answers · ZannyChat v{version}</Text>
            </View>
          </View>
          <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 20 }]}>Find clear answers about your account, conversations, privacy and the features that make ZannyChat yours.</Text>
        </GlassCard>
        <View style={{ minHeight: 50, flexDirection: 'row', alignItems: 'center', borderRadius: 15, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: spacing.md }}>
          <Ionicons name="search-outline" size={18} color={colors.textSecondary} />
          <TextInput value={faqSearch} onChangeText={(value) => { setFaqSearch(value); setOpenIndex(null); }} placeholder="Search help topics or answers" placeholderTextColor={colors.textSecondary} accessibilityLabel="Search help topics and answers" returnKeyType="search" style={[typography.body, { color: colors.textPrimary, flex: 1, minWidth: 0, paddingVertical: spacing.sm, paddingLeft: spacing.sm }]} />
          {faqSearch ? <TouchableOpacity onPress={() => { setFaqSearch(''); setOpenIndex(null); }} accessibilityRole="button" accessibilityLabel="Clear help search" style={{ width: 40, height: 44, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close-circle" size={18} color={colors.textSecondary} /></TouchableOpacity> : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.xs }}>
          <Text style={[typography.caption, { color: colors.primary, fontWeight: '900', letterSpacing: 1.1 }]}>COMMON QUESTIONS</Text>
          <Text style={[typography.small, { color: colors.textSecondary }]}>{visibleFaq.length} of {FAQ.length}</Text>
        </View>
        {visibleFaq.map(({ item, index }) => {
          const open = openIndex === index;
          return (
            <GlassCard key={index} style={{ marginBottom: spacing.sm }} noPadding intensity={26}>
              <TouchableOpacity
                onPress={() => setOpenIndex(open ? null : index)}
                accessibilityLabel={item.q}
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                style={[styles.faqRow, { padding: spacing.md }]}
              >
                <Text style={[typography.bodyStrong, { color: colors.textPrimary, flex: 1, minWidth: 0 }]}>{item.q}</Text>
                <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
              </TouchableOpacity>
              {open && (
                <Text
                  style={[
                    typography.caption,
                    { color: colors.textSecondary, lineHeight: 20, paddingHorizontal: spacing.md, paddingBottom: spacing.md },
                  ]}
                >
                  {item.a}
                </Text>
              )}
            </GlassCard>
          );
        })}

        {visibleFaq.length === 0 ? <GlassCard contentStyle={{ padding: spacing.lg, alignItems: 'center', gap: spacing.sm }}>
          <Ionicons name="search-outline" size={26} color={colors.textSecondary} />
          <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>No matching help topics</Text>
          <Text style={[typography.caption, { color: colors.textSecondary, textAlign: 'center' }]}>Try another word or clear your search to browse all answers.</Text>
          <TouchableOpacity onPress={() => setFaqSearch('')} accessibilityRole="button" accessibilityLabel="Clear help search" style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: spacing.md }}><Text style={[typography.bodyStrong, { color: colors.primary }]}>Clear search</Text></TouchableOpacity>
        </GlassCard> : null}
        <GlassCard glow contentStyle={{ gap: spacing.md, padding: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Text style={[typography.caption, { color: colors.primary, fontWeight: '900', letterSpacing: 1.1 }]}>ZANNYCHAT CARE</Text>
              <Text style={[typography.heading, { color: colors.textPrimary, fontSize: 20 }]}>Your support centre</Text>
              <Text style={[typography.caption, { color: colors.textSecondary }]}>Create a private request and follow the conversation here.</Text>
            </View>
            <TouchableOpacity onPress={() => setShowSupportForm((value) => !value)} accessibilityRole="button" accessibilityLabel={showSupportForm ? 'Cancel new support request' : 'Open new support request'} style={{ minHeight: 42, paddingHorizontal: spacing.md, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}>
              <Text style={[typography.caption, { color: colors.onPrimary || '#fff', fontWeight: '900' }]}>{showSupportForm ? 'Cancel' : 'New request'}</Text>
            </TouchableOpacity>
          </View>
          {supportNotice ? <View accessibilityRole="status" accessibilityLiveRegion="polite" style={{ padding: spacing.md, borderRadius: 12, borderWidth: 1, borderColor: colors.primary + '55', backgroundColor: colors.primary + '12', flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm }}><Ionicons name="checkmark-circle-outline" size={19} color={colors.primary} /><Text style={[typography.caption, { color: colors.textPrimary, flex: 1, lineHeight: 19 }]}>{supportNotice}</Text></View> : null}
          {showSupportForm ? (
            <View style={{ gap: spacing.sm }}>
              <Text style={[typography.caption, { color: colors.textSecondary, fontWeight: '800' }]}>WHAT DO YOU NEED HELP WITH?</Text>
              <TextInput value={supportSubject} onChangeText={setSupportSubject} maxLength={120} placeholder="Short subject" placeholderTextColor={colors.textSecondary} accessibilityLabel="Support request subject" style={[typography.body, { color: colors.textPrimary, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: spacing.md, minHeight: 48 }]} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
                {SUPPORT_CATEGORIES.map((category) => {
                  const active = supportCategory === category;
                  return <TouchableOpacity key={category} onPress={() => setSupportCategory(category)} accessibilityRole="button" accessibilityLabel={'Select ' + category + ' support category'} accessibilityState={{ selected: active }} style={{ paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: 99, borderWidth: 1, borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primary + '20' : colors.surface }}>
                    <Text style={[typography.small, { color: active ? colors.primary : colors.textSecondary, fontWeight: active ? '900' : '600', textTransform: 'capitalize' }]}>{category}</Text>
                  </TouchableOpacity>;
                })}
              </View>
              <TextInput value={supportMessage} onChangeText={setSupportMessage} maxLength={5000} multiline textAlignVertical="top" placeholder="Describe what happened and what you need help with…" placeholderTextColor={colors.textSecondary} accessibilityLabel="Support request description" style={[typography.body, { color: colors.textPrimary, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: spacing.md, minHeight: 116 }]} />
              <TouchableOpacity onPress={handleCreateSupportCase} disabled={supportSubmitting} accessibilityRole="button" accessibilityLabel="Submit support request" style={{ minHeight: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary, opacity: supportSubmitting ? 0.6 : 1 }}>
                <Text style={[typography.bodyStrong, { color: colors.onPrimary || '#fff' }]}>{supportSubmitting ? 'Sending request…' : 'Submit support request'}</Text>
              </TouchableOpacity>
            </View>
          ) : null}
          <View style={{ height: 1, backgroundColor: colors.border }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text style={[typography.caption, { color: colors.primary, fontWeight: '900', letterSpacing: 1.1 }]}>{showArchivedCases ? 'ARCHIVED REQUESTS' : 'MY SUPPORT REQUESTS'}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
              <TouchableOpacity onPress={() => setShowArchivedCases((value) => !value)} accessibilityRole="button" accessibilityLabel={showArchivedCases ? 'Show active support requests' : 'Show archived support requests'} style={{ minHeight: 40, paddingHorizontal: spacing.sm, justifyContent: 'center' }}>
                <Text style={[typography.small, { color: colors.primary, fontWeight: '800' }]}>{showArchivedCases ? 'Active' : 'Archive'}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={refreshSupportCases} accessibilityRole="button" accessibilityLabel="Refresh support requests" style={{ padding: spacing.xs }}><Ionicons name="refresh-outline" size={17} color={colors.textSecondary} /></TouchableOpacity>
            </View>
          </View>
          {supportLoading ? <Text style={[typography.caption, { color: colors.textSecondary }]}>Loading your requests…</Text> : null}
          {supportError ? <Text style={[typography.caption, { color: colors.danger || colors.textSecondary }]}>{supportError}</Text> : null}
          {!supportLoading && !supportError && supportCases.length === 0 ? <Text style={[typography.caption, { color: colors.textSecondary, lineHeight: 19 }]}>{showArchivedCases ? 'No archived requests. Resolved requests you archive will appear here.' : 'No support requests yet. If something is not working as expected, open a new request and our team can follow up here.'}</Text> : null}
          {supportCases.map((item) => {
            const selected = selectedSupportCase?.case_id === item.case_id;
            return (
              <View key={item.case_id} style={{ padding: spacing.md, borderRadius: 13, borderWidth: 1, borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primary + '12' : colors.surface, gap: 4 }}>
                <TouchableOpacity onPress={() => handleOpenSupportCase(item)} accessibilityRole="button" accessibilityLabel={'Open support case ' + item.case_number + ': ' + item.subject} accessibilityState={{ selected }} style={{ gap: 4 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm }}>
                    <Text style={[typography.bodyStrong, { color: colors.textPrimary, flex: 1 }]}>#{item.case_number} · {item.subject}</Text>
                    <Text style={[typography.small, { color: colors.primary, textTransform: 'capitalize' }]}>{String(item.status).replaceAll('_', ' ')}</Text>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}><Text style={[typography.small, { color: colors.textSecondary, textTransform: 'capitalize', flex: 1 }]}>{item.category} · Updated {new Date(item.last_activity_at).toLocaleDateString()}</Text>{!selected && !showArchivedCases && hasUnreadSupportActivity(item, supportReadState) ? <Text style={[typography.small, { color: colors.primary, fontWeight: '900' }]}>NEW ACTIVITY</Text> : null}</View>
                </TouchableOpacity>
                {showArchivedCases ? (
                  <View style={{ flexDirection: 'row', justifyContent: 'flex-end', gap: spacing.sm }}>
                    <TouchableOpacity onPress={() => handleSupportCaseState('unarchive', item)} accessibilityRole="button" accessibilityLabel="Restore archived support request" style={{ minHeight: 42, justifyContent: 'center', paddingHorizontal: spacing.sm }}>
                      <Text style={[typography.small, { color: colors.primary, fontWeight: '800' }]}>Restore</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => handleSupportCaseState('hide', item)} accessibilityRole="button" accessibilityLabel="Remove archived support request from my list" style={{ minHeight: 42, justifyContent: 'center', paddingHorizontal: spacing.sm }}>
                      <Text style={[typography.small, { color: colors.danger || colors.textSecondary, fontWeight: '800' }]}>Remove from list</Text>
                    </TouchableOpacity>
                  </View>
                ) : ['resolved', 'closed'].includes(item.status) ? (
                  <TouchableOpacity onPress={() => handleSupportCaseState('archive', item)} accessibilityRole="button" accessibilityLabel="Archive resolved support request" style={{ alignSelf: 'flex-end', minHeight: 42, justifyContent: 'center', paddingHorizontal: spacing.sm }}>
                    <Text style={[typography.small, { color: colors.primary, fontWeight: '800' }]}>Archive</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
          {selectedSupportCase ? (
            <View style={{ gap: spacing.sm, padding: spacing.md, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Case conversation</Text>
                <TouchableOpacity onPress={() => { setSelectedSupportCase(null); setSupportMessages([]); }} accessibilityRole="button" accessibilityLabel="Close support case conversation"><Ionicons name="close" size={18} color={colors.textSecondary} /></TouchableOpacity>
              </View>
              {supportMessages.map((entry) => <View key={entry.message_id} style={{ padding: spacing.sm, borderRadius: 10, backgroundColor: colors.background, gap: 3 }}>
                <Text style={[typography.small, { color: colors.primary, fontWeight: '800' }]}>{entry.author_type === 'system' ? 'ZannyChat automated acknowledgement' : entry.author_type === 'staff' ? 'ZannyChat Support' : 'You'} · {new Date(entry.created_at).toLocaleString()}</Text>
                <Text style={[typography.caption, { color: colors.textPrimary, lineHeight: 19 }]}>{entry.body}</Text>
                {Array.isArray(entry.attachments) ? entry.attachments.map((attachment, index) => (
                  <TouchableOpacity key={attachment.path || index} disabled={!attachment.signedUrl || supportDownloadingAttachmentKey === String(attachment.path || attachment.name || '')} onPress={() => handleOpenSupportAttachment(attachment)} accessibilityRole="button" accessibilityLabel={'Open support attachment ' + attachment.name} style={{ minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: 10, backgroundColor: colors.surface, opacity: attachment.signedUrl ? 1 : 0.55 }}>
                    <Ionicons name="document-attach-outline" size={18} color={colors.accent} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={[typography.small, { color: colors.textPrimary, fontWeight: '700' }]}>{attachment.name}</Text>
                      <Text style={[typography.small, { color: colors.textSecondary }]}>{Math.max(1, Math.round(Number(attachment.size || 0) / 1024))} KB · {!attachment.signedUrl ? 'Link unavailable' : supportDownloadingAttachmentKey === String(attachment.path || attachment.name || '') ? 'Opening secure download…' : 'Secure download'}</Text>
                    </View>
                    <Ionicons name={supportDownloadingAttachmentKey === String(attachment.path || attachment.name || '') ? 'hourglass-outline' : 'download-outline'} size={17} color={colors.primary} />
                  </TouchableOpacity>
                )) : null}
              </View>)}
              {selectedSupportCase.status === 'closed' ? <Text style={[typography.caption, { color: colors.textSecondary }]}>This case is closed. Create a new request if you need further help.</Text> : <View style={{ gap: spacing.sm }}>
                {supportReplyAttachments.length ? <View style={{ gap: spacing.xs }}>
                  {supportReplyAttachments.map((asset, index) => <View key={asset.uri + index} style={{ minHeight: 42, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm, borderRadius: 10, backgroundColor: colors.background }}>
                    <Ionicons name="document-outline" size={17} color={colors.accent} />
                    <Text numberOfLines={1} style={[typography.small, { color: colors.textPrimary, flex: 1 }]}>{asset.name}</Text>
                    <TouchableOpacity onPress={() => setSupportReplyAttachments((items) => items.filter((_, itemIndex) => itemIndex !== index))} accessibilityRole="button" accessibilityLabel={'Remove attachment ' + asset.name} style={{ minWidth: 42, minHeight: 42, alignItems: 'center', justifyContent: 'center' }}><Ionicons name="close-circle-outline" size={18} color={colors.textSecondary} /></TouchableOpacity>
                  </View>)}
                </View> : null}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>{SUPPORT_CUSTOMER_QUICK_REPLIES.map((item) => <TouchableOpacity key={item.label} onPress={() => setSupportReply(item.message)} accessibilityRole="button" accessibilityLabel={'Use quick reply: ' + item.label} style={{ minHeight: 36, justifyContent: 'center', paddingHorizontal: spacing.sm, borderRadius: 99, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.background }}><Text style={[typography.small, { color: colors.primary, fontWeight: '800' }]}>{item.label}</Text></TouchableOpacity>)}</View>
                <TextInput value={supportReply} onChangeText={setSupportReply} multiline maxLength={5000} placeholder="Write a reply…" placeholderTextColor={colors.textSecondary} accessibilityLabel="Reply to support request" style={[typography.body, { color: colors.textPrimary, minHeight: 76, borderWidth: 1, borderColor: colors.border, borderRadius: 11, padding: spacing.sm }]} />
                <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm }}>
                  <TouchableOpacity onPress={handlePickSupportAttachments} disabled={supportReplying || supportAttachmentPicking || supportReplyAttachments.length >= 5} accessibilityRole="button" accessibilityLabel="Attach files to support reply" style={{ minHeight: 44, paddingHorizontal: spacing.md, borderRadius: 11, borderWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', gap: spacing.xs, opacity: supportReplying || supportAttachmentPicking ? 0.5 : 1 }}>
                    <Ionicons name="attach-outline" size={18} color={colors.accent} />
                    <Text style={[typography.small, { color: colors.textPrimary, fontWeight: '700' }]}>{supportAttachmentPicking ? 'Opening…' : 'Attach file'}</Text>
                  </TouchableOpacity>
                  <Text style={[typography.small, { color: colors.textSecondary, flex: 1, textAlign: 'right' }]}>Up to 5 files · 10 MiB each</Text>
                </View>
                <TouchableOpacity onPress={handleReplySupportCase} disabled={supportReplying || (!supportReply.trim() && supportReplyAttachments.length === 0)} accessibilityRole="button" accessibilityLabel="Send support reply" style={{ minHeight: 44, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: supportReplying || (!supportReply.trim() && supportReplyAttachments.length === 0) ? 0.55 : 1 }}>
                  <Text style={[typography.bodyStrong, { color: colors.onPrimary || '#fff' }]}>{supportReplying ? (supportAttachmentProgress || 'Sending…') : 'Send reply'}</Text>
                </TouchableOpacity>
              </View>}
            </View>
          ) : null}
        </GlassCard>

        <TouchableOpacity onPress={handleContact} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel="Contact ZannyChat support by email" style={{ minHeight: 52, justifyContent: 'center' }}>
          <GlassCard contentStyle={styles.contactRow} intensity={26}>
            <Ionicons name="mail-outline" size={20} color={colors.accent} />
            <Text style={[typography.body, { color: colors.textPrimary, flex: 1, minWidth: 0, marginLeft: spacing.sm }]}>
              Contact support
            </Text>
            <Ionicons name="open-outline" size={16} color={colors.textSecondary} />
          </GlassCard>
        </TouchableOpacity>

        <Text style={[typography.small, { color: colors.textSecondary, textAlign: 'center', marginTop: spacing.lg }]}>
          ZannyChat v{version}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  faqRow: { flexDirection: 'row', alignItems: 'center' },
  contactRow: { flexDirection: 'row', alignItems: 'center' },
});
