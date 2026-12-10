import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const component = fs.readFileSync(path.join(here, './CrownAccessInvitations.js'), 'utf8');
const service = fs.readFileSync(path.join(here, '../services/staffInvitations.js'), 'utf8');
const screen = fs.readFileSync(path.join(here, '../screens/NotificationsScreen.js'), 'utf8');

test('Crown Access invitations are surfaced in the member notification center', () => {
  assert.match(screen, /CrownAccessInvitations/);
  assert.match(component, /listMyStaffInvitations/);
  assert.match(component, /Accept invitation/);
  assert.match(component, /Decline/);
});

test('acceptance provisions a separate strong administrator password', () => {
  assert.match(component, /password\.length < 16/);
  assert.match(component, /normal ZannyChat password will not be changed/);
  assert.match(service, /invitations\/accept/);
});

test('member actions use the authenticated backend transport', () => {
  assert.match(service, /backendFetch\('\/admin-auth\/invitations\/mine'/);
  assert.match(service, /backendFetch\('\/admin-auth\/invitations\/decline'/);
  assert.match(service, /backendFetch\('\/admin-auth\/invitations\/accept'/);
});


test('successful Crown Access acceptance presents a direct admin portal sign-in link', () => {
  assert.ok(component.includes('setPortalReady(true)'));
  assert.ok(component.includes('https://zannychat-admin.vercel.app/sign-in'));
  assert.ok(component.includes('Open ZannyChat Admin'));
  assert.ok(component.includes('Linking.openURL'));
  assert.ok(component.includes('separate password you just created'));
});
