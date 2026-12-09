import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const service = fs.readFileSync(new URL('./supportService.js', import.meta.url), 'utf8');

test('support service uses the authenticated backend transport for all case operations', () => {
  assert.match(service, /import \{ backendFetch, BACKEND_ENABLED \}/);
  assert.match(service, /backendFetch\('\/support\/cases\?archived=' \+ \(archived \? 'true' : 'false'\)\)/);
  assert.match(service, /method: 'POST'/);
  assert.match(service, /\/support\/cases\/' \+ encodeURIComponent\(caseId\)/);
  assert.match(service, /\/messages/);
  assert.match(service, /JSON\.stringify\(\{ subject, category, message \}\)/);
});

test('support service fails clearly when the backend is not configured', () => {
  assert.match(service, /if \(!BACKEND_ENABLED\)/);
  assert.match(service, /active ZannyChat connection/);
});


test('support replies carry attachment metadata through the authenticated backend service', () => {
  assert.match(service, /uploadSupportAttachment/);
  assert.match(service, /uploadSupportCaseAttachment/);
  assert.match(service, /removeSupportCaseAttachment/);
  assert.match(service, /JSON\.stringify\(\{ message, attachments \}\)/);
});
