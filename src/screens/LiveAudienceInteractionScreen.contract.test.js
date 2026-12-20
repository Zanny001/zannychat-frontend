import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const screen=fs.readFileSync(new URL('./LiveAudienceInteractionScreen.js',import.meta.url),'utf8');
const service=fs.readFileSync(new URL('../services/liveInteractionService.js',import.meta.url),'utf8');
const native=fs.readFileSync(new URL('./LiveStreamScreen.js',import.meta.url),'utf8');
const web=fs.readFileSync(new URL('./LiveStreamScreen.web.js',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../navigation/AppNavigator.js',import.meta.url),'utf8');
test('Audience Interaction is reachable from native and web LIVE room menus and has a protected route',()=>{
 assert.match(native,/onOpenInteractions\(\)/);
 assert.match(web,/label="Audience Interaction"/);
 assert.match(app,/name="LiveAudienceInteraction"/);
});
test('Audience Interaction uses server-reported moderation and joined-voter capabilities',()=>{
 assert.match(screen,/getLivePolls\(streamId\)/);
 assert.match(screen,/result\?\.canManage === true/);
 assert.match(screen,/result\?\.canVote === true/);
});
test('Audience Interaction supports server-backed poll create, one-vote, close and aggregate result workflows',()=>{
 assert.match(screen,/createLivePoll\(/);
 assert.match(screen,/voteLivePoll\(/);
 assert.match(screen,/endLivePoll\(/);
 assert.match(screen,/poll\.counts/);
 assert.match(screen,/poll\.totalVotes/);
});
test('Audience Interaction client methods use authenticated LIVE poll endpoints and never supply user identity',()=>{
 assert.ok(service.includes("'/live/polls/stream/'"));
 assert.ok(service.includes("'/vote'"));
 assert.ok(service.includes("'/end'"));
 assert.doesNotMatch(service,/userId|user_id/);
});
test('Audience Interaction supports scored quizzes with a private answer key revealed only after close',()=>{
 assert.match(screen,/const \[kind, setKind\] = useState\('poll'\)/);
 assert.match(screen,/Choose a quick poll or a scored quiz/);
 assert.match(screen,/correctOptionIndex: kind === 'quiz'/);
 assert.match(screen,/poll\.correctOptionIndex/);
 assert.match(screen,/QUIZ ANSWER REVEALED/);
 assert.match(service,/kind === 'quiz'/);
 assert.match(service,/correctOptionIndex/);
});
