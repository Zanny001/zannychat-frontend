import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import Header from '../components/Header';
import GlassCard from '../components/GlassCard';
import { useTheme } from '../theme/ThemeContext';
import { supabase } from '../services/supabaseClient';
import {
  getMyCreatorVerificationApplications,
  getMyCreatorVerificationBadge,
  createCreatorVerificationApplication,
  updateCreatorVerificationApplication,
  getCreatorVerificationEvidenceUploadUrl,
  confirmCreatorVerificationEvidence,
  submitCreatorVerificationApplication,
} from '../services/statusUpdates';

const EVIDENCE_KINDS = [
  { key: 'identity', label: 'Identity document' },
  { key: 'business_registration', label: 'Business registration' },
  { key: 'portfolio', label: 'Creator portfolio' },
  { key: 'social_presence', label: 'Social presence' },
  { key: 'other', label: 'Other evidence' },
];

function statusLabel(status) {
  return ({
    draft: 'Draft',
    submitted: 'Submitted',
    in_review: 'Under review',
    needs_more_info: 'More information needed',
    approved: 'Verified',
    rejected: 'Not approved',
    withdrawn: 'Withdrawn',
  })[status] || 'Not submitted';
}

export default function CreatorVerificationScreen({ navigation }) {
  const { colors, spacing, radii, typography } = useTheme();
  const [applicantType, setApplicantType] = useState('individual');
  const [displayName, setDisplayName] = useState('');
  const [legalName, setLegalName] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [countryCode, setCountryCode] = useState('NG');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [statement, setStatement] = useState('');
  const [evidenceKind, setEvidenceKind] = useState('identity');
  const [applicationId, setApplicationId] = useState(null);
  const [applicationStatus, setApplicationStatus] = useState('new');
  const [evidenceCount, setEvidenceCount] = useState(0);
  const [reviewerNotes, setReviewerNotes] = useState('');
  const [badge, setBadge] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const editable = !applicationStatus || ['new', 'draft', 'needs_more_info'].includes(applicationStatus);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [applications, badgeResult] = await Promise.all([
        getMyCreatorVerificationApplications(),
        getMyCreatorVerificationBadge(),
      ]);
      setBadge(badgeResult?.badge || null);
      const active = (applications || []).find((item) => ['draft', 'submitted', 'in_review', 'needs_more_info'].includes(item.status));
      const latest = active || (applications || [])[0] || null;
      if (latest) {
        setApplicationId(latest.application_id);
        setApplicationStatus(latest.status);
        setApplicantType(latest.applicant_type || 'individual');
        setDisplayName(latest.display_name || '');
        setLegalName(latest.legal_name || '');
        setBusinessName(latest.business_name || '');
        setCountryCode(latest.country_code || 'NG');
        setWebsiteUrl(latest.website_url || '');
        setStatement(latest.statement || '');
        setEvidenceCount(Number(latest.evidence_count || 0));
        setReviewerNotes(latest.reviewer_notes || '');
      } else {
        setApplicationId(null);
        setApplicationStatus('new');
        setEvidenceCount(0);
      }
    } catch (loadError) {
      setError(loadError?.message || 'Could not load creator verification.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const applicationPayload = () => ({
    applicantType,
    displayName: displayName.trim(),
    legalName: legalName.trim(),
    businessName: businessName.trim(),
    countryCode: countryCode.trim().toUpperCase(),
    websiteUrl: websiteUrl.trim() || null,
    socialLinks: {},
    statement: statement.trim(),
  });

  const saveDraft = async () => {
    if (displayName.trim().length < 2 || legalName.trim().length < 2
        || (applicantType === 'business' && businessName.trim().length < 2)
        || statement.trim().length < 20) {
      throw new Error('Complete your public name, legal name, applicant details and a statement of at least 20 characters.');
    }
    if (applicationId) {
      await updateCreatorVerificationApplication(applicationId, applicationPayload());
      return applicationId;
    }
    const created = await createCreatorVerificationApplication(applicationPayload());
    const id = created?.applicationId;
    if (!id) throw new Error('The verification draft could not be created.');
    setApplicationId(id);
    setApplicationStatus('draft');
    return id;
  };

  const pickAndUploadEvidence = async () => {
    if (!editable || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const id = await saveDraft();
      const result = await DocumentPicker.getDocumentAsync({
        type: ['image/jpeg', 'image/png', 'application/pdf'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.[0]) return;
      const asset = result.assets[0];
      const mimeType = asset.mimeType || '';
      const byteSize = Number(asset.size || 0);
      if (!['image/jpeg', 'image/png', 'application/pdf'].includes(mimeType) || !byteSize || byteSize > 10 * 1024 * 1024) {
        throw new Error('Choose a JPEG, PNG or PDF file up to 10 MB.');
      }
      const upload = await getCreatorVerificationEvidenceUploadUrl(id, {
        name: asset.name || 'verification-evidence',
        mimeType,
        size: byteSize,
        evidenceKind,
      });
      if (!supabase || !upload?.token || !upload?.path) throw new Error('Secure evidence upload is not available on this device.');
      const blob = await (await fetch(asset.uri)).blob();
      const { error: uploadError } = await supabase.storage.from(upload.bucket)
        .uploadToSignedUrl(upload.path, upload.token, blob, { contentType: mimeType, upsert: false });
      if (uploadError) throw uploadError;
      await confirmCreatorVerificationEvidence(id, {
        path: upload.path,
        mimeType,
        byteSize,
        evidenceKind,
      });
      setEvidenceCount((count) => count + 1);
      setNotice('Evidence uploaded securely. It is visible only to you and authorized verification reviewers.');
    } catch (uploadError) {
      setError(uploadError?.message || 'Could not upload verification evidence.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (!editable || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const id = await saveDraft();
      if (evidenceCount < 1) throw new Error('Upload at least one evidence file before submitting.');
      await submitCreatorVerificationApplication(id);
      setApplicationStatus('submitted');
      setNotice('Your application has been submitted for review. We will update its status here.');
      await load();
    } catch (submitError) {
      setError(submitError?.message || 'Could not submit verification application.');
    } finally {
      setBusy(false);
    }
  };

  const field = (label, value, setter, options = {}) => (
    <View style={{ marginBottom: spacing.sm }}>
      <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: 6 }]}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={setter}
        editable={editable && !busy}
        multiline={Boolean(options.multiline)}
        maxLength={options.maxLength || 300}
        keyboardType={options.keyboardType || 'default'}
        autoCapitalize={options.autoCapitalize || 'sentences'}
        placeholder={options.placeholder || label}
        placeholderTextColor={colors.textSecondary}
        accessibilityLabel={label}
        style={{
          minHeight: options.multiline ? 112 : 48,
          borderWidth: 1,
          borderColor: colors.border,
          borderRadius: radii.md || 12,
          paddingHorizontal: spacing.md,
          paddingVertical: spacing.sm,
          color: colors.textPrimary,
          textAlignVertical: options.multiline ? 'top' : 'center',
          backgroundColor: colors.surface,
        }}
      />
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Header eyebrow="CREATOR TRUST" title="Publisher verification" subtitle="Apply for a verified creator or business badge" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={{ padding: spacing.md, paddingBottom: spacing.xl }} keyboardShouldPersistTaps="handled">
        {loading ? <ActivityIndicator color={colors.primary} style={{ marginVertical: spacing.xl }} /> : null}
        {badge ? <GlassCard style={{ marginBottom: spacing.md, padding: spacing.md }}>
          <Text style={[typography.bodyStrong, { color: colors.primary }]}>Verified publisher</Text>
          <Text style={[typography.body, { color: colors.textPrimary, marginTop: 4 }]}>{badge.display_name} · {badge.applicant_type === 'business' ? badge.business_name || 'Business' : 'Creator'}</Text>
          <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 4 }]}>Verified {new Date(badge.verified_at).toLocaleDateString()}</Text>
        </GlassCard> : null}
        {applicationStatus === 'rejected' || applicationStatus === 'withdrawn' ? <TouchableOpacity
          onPress={() => { setApplicationId(null); setApplicationStatus('new'); setEvidenceCount(0); setReviewerNotes(''); setNotice('You can now prepare a new application.'); setError(''); }}
          accessibilityRole="button" accessibilityLabel="Start a new publisher verification application"
          style={{ minHeight: 46, alignItems: 'center', justifyContent: 'center', borderRadius: radii.md || 12, borderWidth: 1, borderColor: colors.primary, marginBottom: spacing.md }}>
          <Text style={[typography.bodyStrong, { color: colors.primary }]}>Start a new application</Text>
        </TouchableOpacity> : null}
        <GlassCard style={{ padding: spacing.md, marginBottom: spacing.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm }}>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Application status</Text>
            <Text style={[typography.caption, { color: applicationStatus === 'approved' ? colors.primary : colors.textSecondary, fontWeight: '700' }]}>{statusLabel(applicationStatus)}</Text>
          </View>
          {reviewerNotes ? <Text style={[typography.body, { color: colors.textPrimary, marginBottom: spacing.sm }]}>{reviewerNotes}</Text> : null}
          <Text style={[typography.caption, { color: colors.textSecondary }]}>Verification is reviewed by ZannyChat staff. Submitting an application does not guarantee approval.</Text>
        </GlassCard>
        <GlassCard style={{ padding: spacing.md }}>
          <Text style={[typography.bodyStrong, { color: colors.textPrimary, marginBottom: spacing.sm }]}>Applicant details</Text>
          <View style={{ flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.md }}>
            {['individual', 'business'].map((type) => <TouchableOpacity key={type} onPress={() => setApplicantType(type)} disabled={!editable || busy} accessibilityRole="button" accessibilityLabel={type === 'individual' ? 'Apply as an individual creator' : 'Apply as a business'} accessibilityState={{ selected: applicantType === type, disabled: !editable || busy }} style={{ flex: 1, minHeight: 44, borderRadius: radii.md || 12, borderWidth: 1, borderColor: applicantType === type ? colors.primary : colors.border, backgroundColor: applicantType === type ? colors.surface : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              <Text style={[typography.bodyStrong, { color: applicantType === type ? colors.primary : colors.textSecondary }]}>{type === 'individual' ? 'Individual creator' : 'Business'}</Text>
            </TouchableOpacity>)}
          </View>
          {field('Public creator or brand name', displayName, setDisplayName)}
          {field('Legal name', legalName, setLegalName)}
          {applicantType === 'business' ? field('Registered business name', businessName, setBusinessName) : null}
          {field('Country code (e.g. NG)', countryCode, setCountryCode, { maxLength: 2, autoCapitalize: 'characters' })}
          {field('Website (HTTPS)', websiteUrl, setWebsiteUrl, { keyboardType: 'url', autoCapitalize: 'none' })}
          {field('Tell us about your creator or business presence', statement, setStatement, { multiline: true, maxLength: 1500 })}
          <View style={{ marginBottom: spacing.md }}>
            <Text style={[typography.caption, { color: colors.textSecondary, marginBottom: 6 }]}>Evidence category</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs }}>
              {EVIDENCE_KINDS.map((item) => <TouchableOpacity key={item.key} onPress={() => setEvidenceKind(item.key)} disabled={!editable || busy} accessibilityRole="button" accessibilityLabel={item.label} accessibilityState={{ selected: evidenceKind === item.key, disabled: !editable || busy }} style={{ borderRadius: 18, paddingHorizontal: spacing.sm, minHeight: 38, justifyContent: 'center', borderWidth: 1, borderColor: evidenceKind === item.key ? colors.primary : colors.border }}>
                <Text style={[typography.caption, { color: evidenceKind === item.key ? colors.primary : colors.textSecondary }]}>{item.label}</Text>
              </TouchableOpacity>)}
            </View>
          </View>
          <View style={{ padding: spacing.md, borderRadius: radii.md || 12, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginBottom: spacing.md }}>
            <Text style={[typography.bodyStrong, { color: colors.textPrimary }]}>Private evidence</Text>
            <Text style={[typography.caption, { color: colors.textSecondary, marginTop: 4, marginBottom: spacing.sm }]}>{evidenceCount} of 5 files uploaded · JPEG, PNG or PDF · maximum 10 MB each.</Text>
            <TouchableOpacity onPress={pickAndUploadEvidence} disabled={!editable || busy || evidenceCount >= 5} accessibilityRole="button" accessibilityLabel="Upload verification evidence" accessibilityState={{ disabled: !editable || busy || evidenceCount >= 5, busy }} style={{ minHeight: 48, borderRadius: radii.md || 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: !editable || busy || evidenceCount >= 5 ? 0.5 : 1 }}>
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={[typography.bodyStrong, { color: '#FFFFFF' }]}>Choose and upload evidence</Text>}
            </TouchableOpacity>
          </View>
          {error ? <Text accessibilityRole="alert" style={[typography.caption, { color: colors.danger || '#D44B5B', marginBottom: spacing.sm }]}>{error}</Text> : null}
          {notice ? <Text accessibilityRole="status" style={[typography.caption, { color: colors.primary, marginBottom: spacing.sm }]}>{notice}</Text> : null}
          {editable ? <TouchableOpacity onPress={submit} disabled={busy} accessibilityRole="button" accessibilityLabel="Submit creator verification application" accessibilityState={{ disabled: busy, busy }} style={{ minHeight: 52, borderRadius: radii.md || 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', opacity: busy ? 0.5 : 1 }}>
            <Text style={[typography.bodyStrong, { color: '#FFFFFF' }]}>{busy ? 'Please wait…' : 'Submit for review'}</Text>
          </TouchableOpacity> : null}
          <TouchableOpacity onPress={load} disabled={busy || loading} accessibilityRole="button" accessibilityLabel="Refresh verification status" style={{ minHeight: 46, alignItems: 'center', justifyContent: 'center', marginTop: spacing.xs }}>
            <Text style={[typography.caption, { color: colors.primary }]}>Refresh application status</Text>
          </TouchableOpacity>
        </GlassCard>
      </ScrollView>
    </View>
  );
}
