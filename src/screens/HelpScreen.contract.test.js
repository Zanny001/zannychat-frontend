import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const screen = fs.readFileSync(new URL('./HelpScreen.js', import.meta.url), 'utf8');

test('Help opens with a Crown Aurora support concierge and current app version', () => {
  assert.match(screen, /HERE WHEN YOU NEED US/);
  assert.match(screen, /A little help goes a long way\./);
  assert.match(screen, /\{FAQ\.length\} quick answers/);
  assert.match(screen, /COMMON QUESTIONS/);
});

test('Help keeps FAQ content expandable and accessible', () => {
  assert.match(screen, /accessibilityRole="button"/);
  assert.match(screen, /accessibilityState=\{\{ expanded: open \}\}/);
  assert.match(screen, /setOpenIndex\(open \? null : index\)/);
  assert.match(screen, /\{item\.a\}/);
});

test('Help support contact remains configured-only and reports unavailable mail safely', () => {
  assert.match(screen, /EXPO_PUBLIC_SUPPORT_EMAIL/);
  assert.match(screen, /Support contact unavailable/);
  assert.match(screen, /mailto:\$\{supportEmail\}/);
  assert.match(screen, /No mail app/);
});

test('Help supports local search across FAQ questions and answers with a clear empty state', () => {
  assert.match(screen, /Search help topics and answers/);
  assert.match(screen, /const visibleFaq = FAQ\.map/);
  assert.match(screen, /\(item\.q \+ ' ' \+ item\.a\)\.toLowerCase\(\)/);
  assert.match(screen, /visibleFaq\.map\(\(\{ item, index \}\)/);
  assert.match(screen, /No matching help topics/);
  assert.match(screen, /Clear help search/);
  assert.match(screen, /visibleFaq\.length/);
});

test('Help search preserves FAQ expansion state by original question index and keeps support available', () => {
  assert.match(screen, /setOpenIndex\(null\)/);
  assert.match(screen, /accessibilityState=\{\{ expanded: open \}\}/);
  assert.match(screen, /onPress=\{handleContact\}/);
  assert.match(screen, /EXPO_PUBLIC_SUPPORT_EMAIL/);
});

test('Help includes authenticated in-app support case creation and conversation follow-up', () => {
  assert.match(screen, /createSupportCase/);
  assert.match(screen, /listSupportCases/);
  assert.match(screen, /getSupportCase/);
  assert.match(screen, /replySupportCase/);
  assert.match(screen, /MY SUPPORT REQUESTS/);
  assert.match(screen, /Submit support request/);
  assert.match(screen, /Send reply/);
  assert.match(screen, /SUPPORT_CATEGORIES/);
  assert.match(screen, /selectedSupportCase\.status === 'closed'/);
});


test('support conversations identify automated acknowledgements and offer customer-scoped archiving', () => {
  assert.match(screen, /ZannyChat automated acknowledgement/);
  assert.match(screen, /setSupportCaseState/);
  assert.match(screen, /ARCHIVED REQUESTS/);
  assert.match(screen, /Remove from list/);
  assert.match(screen, /ZannyChat retains the support record for service and audit purposes/);
});


test('support reply composer accepts secure file attachments and renders expiring signed links', () => {
  assert.match(screen, /DocumentPicker\.getDocumentAsync/);
  assert.match(screen, /supportReplyAttachments/);
  assert.match(screen, /uploadSupportCaseAttachment/);
  assert.match(screen, /removeSupportCaseAttachment/);
  assert.match(screen, /Up to 5 files · 10 MiB each/);
  assert.match(screen, /attachment\.signedUrl/);
  assert.match(screen, /Secure download/);
});


test('new support cases open their persisted automated acknowledgement immediately', () => {
  assert.match(screen, /setSupportNotice\('Your request #' \+ result\.case\.case_number/);
  assert.match(screen, /const acknowledgementVisible = Array\.isArray\(detail\.messages\)/);
  assert.match(screen, /author_type === 'system'/);
  assert.match(screen, /a human support officer has not reviewed it yet/);
  assert.match(screen, /ZannyChat automated acknowledgement/);
});

test('support conversations show quick replies and account-scoped unread activity markers', () => {
  assert.match(screen, /SUPPORT_CUSTOMER_QUICK_REPLIES/);
  assert.match(screen, /Use quick reply:/);
  assert.match(screen, /loadSupportReadState/);
  assert.match(screen, /markSupportCaseRead/);
  assert.match(screen, /hasUnreadSupportActivity/);
  assert.match(screen, /NEW ACTIVITY/);
});


test('support attachment composer reports per-file upload and send progress', () => {
  assert.match(screen, /supportAttachmentProgress/);
  assert.match(screen, /Uploading file /);
  assert.match(screen, /Sending reply…/);
  assert.match(screen, /supportAttachmentProgress \|\| 'Sending…'/);
});


test('support attachment downloads show an opening state and recover from expired signed links', () => {
  assert.match(screen, /handleOpenSupportAttachment/);
  assert.match(screen, /supportDownloadingAttachmentKey/);
  assert.match(screen, /Opening secure download…/);
  assert.match(screen, /secure file link may have expired/);
});
