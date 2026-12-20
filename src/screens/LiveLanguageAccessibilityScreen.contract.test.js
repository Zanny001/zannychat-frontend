import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen=fs.readFileSync(new URL('./LiveLanguageAccessibilityScreen.js',import.meta.url),'utf8');
test('Accessibility and Language Centre reflects actual backend transcription and translation capability',()=>{
 assert.match(screen,/getLiveTranslationStatus\(\)/);
 assert.match(screen,/status\?\.transcription/);
 assert.match(screen,/status\?\.translation/);
 assert.match(screen,/on-demand for text you provide/);
 assert.match(screen,/does not listen to the room or create a stored transcript/);
});
test('Translation requests use the authenticated active-stream service contract',()=>{
 assert.match(screen,/translateLiveTextSegment/);
 assert.match(screen,/streamId,/);
 assert.match(screen,/targetLanguage/);
});