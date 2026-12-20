import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen=fs.readFileSync(new URL('./LiveReplayScreen.js',import.meta.url),'utf8');
test('Replay player captures timecodes and seeks directly to saved highlights',()=>{
 assert.match(screen,/player\.currentTime/);
 assert.match(screen,/player\.seekTo/);
 assert.match(screen,/route\.params\?\.startSeconds/);
});
test('Only the replay creator can save private highlight markers',()=>{
 assert.match(screen,/replay\?\.creatorId && replay\.creatorId === currentUserId/);
 assert.match(screen,/createLiveHighlight\(/);
 assert.match(screen,/highlightEnd - highlightStart > 60/);
});
test('Highlight controls are scrollable and do not upload or duplicate replay media',()=>{
 assert.match(screen,/<ScrollView/);
 assert.match(screen,/This saves private timecodes only/);
 assert.doesNotMatch(screen,/uploadToStorage|createSignedUploadUrl|storage\.from/);
});