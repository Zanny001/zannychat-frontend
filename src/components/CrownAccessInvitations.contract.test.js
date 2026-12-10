const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const component = fs.readFileSync(path.join(__dirname, './CrownAccessInvitations.js'), 'utf8');
const service = fs.readFileSync(path.join(__dirname, '../services/staffInvitations.js'), 'utf8');
const screen = fs.readFileSync(path.join(__dirname, '../screens/NotificationsScreen.js'), 'utf8');

test('Crown Access invitations are surfaced in the member notification center', () => {
  assert.match(screen, /CrownAccessInvitations/);
  assert.match(component, /listMyStaffInvitations/);
  assert.match(component, /Accept invitation/);
  assert.match(component, /Decline/);
});

test('acceptance provisions a separate strong administrator password', () => {
  assert.match(component, /password\.length < 16/);
  assert.match(component, /normal ZannyChat password will not be changed/);
  assert.match(service, /accept_platform_admin_invite|invitations\/accept/);
});

test('member actions use the authenticated backend transport', () => {
  assert.match(service, /backendFetch\('\/admin-auth\/invitations\/mine'/);
  assert.match(service, /backendFetch\('\/admin-auth\/invitations\/decline'/);
  assert.match(service, /backendFetch\('\/admin-auth\/invitations\/accept'/);
});
