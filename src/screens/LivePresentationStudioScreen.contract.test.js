import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen=fs.readFileSync(new URL('./LivePresentationStudioScreen.js',import.meta.url),'utf8');
const native=fs.readFileSync(new URL('./LiveStreamScreen.js',import.meta.url),'utf8');
const web=fs.readFileSync(new URL('./LiveStreamScreen.web.js',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../navigation/AppNavigator.js',import.meta.url),'utf8');
test('Presentation Studio is reachable from native and web broadcast menus only in publisher video contexts',()=>{
 assert.match(native,/onOpenPresentation\(\{ screenShareEnabled \}\)/);
 assert.match(web,/label="Presentation Studio"/);
 assert.match(app,/name="LivePresentationStudio"/);
});
test('Presentation Studio requires confirmed screen-share state and gates iOS to in-app image presentation',()=>{
 assert.match(screen,/screenShareEnabled === true/);
 assert.match(screen,/type: Platform\.OS === 'ios' \? \['image\/\*'\] : PRESENTATION_TYPES/);
 assert.match(screen,/iOS app-only sharing/);
});
test('Presentation Studio selects local media and does not upload private files to backend storage',()=>{
 assert.match(screen,/DocumentPicker\.getDocumentAsync/);
 assert.match(screen,/Sharing\.shareAsync/);
 assert.match(screen,/The file is selected locally/);
 assert.doesNotMatch(screen,/backendFetch|uploadToStorage|supabase\.storage/);
});

test('Presentation Studio supports bounded local image decks with presenter page controls',()=>{
 assert.match(screen,/multiple: true/);
 assert.match(screen,/slice\(0, 20\)/);
 assert.match(screen,/20 \* 1024 \* 1024/);
 assert.match(screen,/setDeckIndex/);
 assert.match(screen,/Slide \{deckIndex \+ 1\} of \{imageDeck\.length\}/);
 assert.match(screen,/Show next presentation slide/);
 assert.match(screen,/Files remain on-device/);
});
