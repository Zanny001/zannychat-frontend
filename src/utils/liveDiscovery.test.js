import test from 'node:test';
import assert from 'node:assert/strict';
import { filterLiveStreams } from './liveDiscovery.js';

const streams = [
  { id: '1', title: 'Afrobeats Night', description: 'Live music', creator_id: 'a', creator_name: 'Zanny', visibility: 'public' },
  { id: '2', title: 'Design Studio', description: 'Product design Q&A', creator_id: 'b', creator: { name: 'Ada' }, visibility: 'followers' },
  { id: '3', title: 'Sunday Chat', creator_id: 'a', creatorName: 'Nneka', visibility: 'public' },
];

test('LIVE discovery searches titles, descriptions and creator names case-insensitively', () => {
  assert.deepEqual(filterLiveStreams(streams, { query: 'AFRO' }).map((item) => item.id), ['1']);
  assert.deepEqual(filterLiveStreams(streams, { query: 'product design' }).map((item) => item.id), ['2']);
  assert.deepEqual(filterLiveStreams(streams, { query: 'nneka' }).map((item) => item.id), ['3']);
});

test('LIVE discovery combines search with existing following and public filters', () => {
  assert.deepEqual(filterLiveStreams(streams, { filter: 'following', followingIds: ['a'], query: 'chat' }).map((item) => item.id), ['3']);
  assert.deepEqual(filterLiveStreams(streams, { filter: 'public', query: 'design' }), []);
});

test('LIVE discovery handles empty queries and malformed collections safely', () => {
  assert.deepEqual(filterLiveStreams(streams, { query: '  ' }).map((item) => item.id), ['1', '2', '3']);
  assert.deepEqual(filterLiveStreams(null), []);
});


test('LIVE discovery filters by server-provided category without changing stream visibility', () => {
  const categorized = [
    { id: 'music', title: 'Live set', creator_id: 'a', visibility: 'public', category: 'entertainment' },
    { id: 'tech', title: 'Product launch', creator_id: 'b', visibility: 'public', category: 'technology' },
    { id: 'legacy', title: 'Open chat', creator_id: 'c', visibility: 'public' },
  ];
  assert.deepEqual(filterLiveStreams(categorized, { category: 'technology' }).map((item) => item.id), ['tech']);
  assert.deepEqual(filterLiveStreams(categorized, { category: 'all' }).map((item) => item.id), ['music', 'tech', 'legacy']);
  assert.deepEqual(filterLiveStreams(categorized, { category: 'education', filter: 'public' }), []);
});

test('LIVE discovery combines category, creator search and following filters', () => {
  const categorized = [
    { id: 'one', title: 'Design clinic', creator_id: 'a', creator_name: 'Ada', visibility: 'public', category: 'education' },
    { id: 'two', title: 'Design news', creator_id: 'b', creator_name: 'Nneka', visibility: 'public', category: 'entertainment' },
  ];
  assert.deepEqual(filterLiveStreams(categorized, { category: 'education', filter: 'following', followingIds: ['a'], query: 'ada' }).map((item) => item.id), ['one']);
});
