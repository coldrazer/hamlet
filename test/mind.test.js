import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReply, extractJson, needsEscalation, sanitizeAction, topicOf, sentimentOf } from '../web/core/mind.js';

test('parses plain, fenced, wrapped and reasoning-prefixed JSON', () => {
  const j = '{"say":"Hello","action":"warm","target":"Odile","mood":0.2}';
  for (const t of [j, '```json\n' + j + '\n```', 'Sure! ' + j + ' Hope that helps.', '<think>hmm {not json}</think>' + j]) {
    const r = parseReply(t);
    assert.equal(r.say, 'Hello');
    assert.equal(r.action, 'warm');
    assert.equal(r.target, 'Odile');
  }
});

test('repairs trailing commas and single quotes', () => {
  assert.deepEqual(extractJson("{'say': 'hi', 'action': 'none',}"), { say: 'hi', action: 'none' });
});

test('rejects text with no JSON', () => {
  assert.equal(parseReply('I would rather not say.'), null);
  assert.equal(parseReply('{"say": "unterminated'), null);
});

test('clamps fields', () => {
  const r = parseReply(JSON.stringify({ say: 'x'.repeat(400), action: 'Trade Offer', qty: 500, price: -3, mood: 9, good: 'diamonds' }));
  assert.ok(r.say.length <= 140);
  assert.equal(r.action, 'trade_offer');
  assert.equal(r.qty, 20);
  assert.equal(r.price, 0);
  assert.equal(r.mood, 1);
  assert.equal(r.good, '');
});

test('fast replies reaching for plot actions escalate; others are sanitized', () => {
  const req = { intent: 'small_talk', escalated: false };
  assert.equal(needsEscalation(req, { action: 'accuse' }, 'fast'), true);
  assert.equal(needsEscalation(req, { action: 'accuse' }, 'strong'), false);
  assert.equal(needsEscalation({ ...req, escalated: true }, { action: 'accuse' }, 'fast'), false);
  const r = sanitizeAction(req, { action: 'trade_offer' });
  assert.equal(r.action, 'none');
});

test('rumor topics and sentiment', () => {
  assert.equal(topicOf('Juniper was by the chapel box at dawn'), 'theft');
  assert.equal(topicOf('Rook stole apples from Dame Hester’s tree'), 'grievance');
  assert.equal(sentimentOf('Wren is honest'), 1);
  assert.equal(sentimentOf('Liesel cheats people'), -1);
});
