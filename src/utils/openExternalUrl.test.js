import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const source = fs.readFileSync(new URL('./openExternalUrl.js', import.meta.url), 'utf8');

test('external URL classifier allows only explicit HTTP(S), email and telephone schemes', () => {
  assert.match(source, /if \(\/^https\?:\\\/\\\\\/i\.test\(destination\)\) return 'web'/);
  assert.match(source, /if \(\/\^\(mailto\|tel\):\/i\.test\(destination\)\) return 'system'/);
  assert.ok(source.includes("return null;"));
  assert.ok(source.includes("This link uses an unsupported address format."));
});

test('external URL opening uses the in-app browser for web destinations and OS handlers for contact links', () => {
  assert.ok(source.includes('WebBrowser.openBrowserAsync(destination'));
  assert.ok(source.includes('Linking.openURL(destination)'));
  assert.ok(source.includes("const isContactUrl = /^(mailto|tel):/i.test(destination)"));
});
