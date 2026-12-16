import { test } from 'node:test';
import assert from 'node:assert/strict';
import { route, scoreImportance, thresholdFor, budgetBump } from '../web/core/router.js';
import { DEFAULT_CONFIG } from '../web/core/config.js';

const s = (effort, routing = 'auto') => ({ effort, routing });

test('small talk stays on the fast lane even at max effort', () => {
  assert.equal(route({ intent: 'small_talk' }, s('max'), null, DEFAULT_CONFIG).lane, 'fast');
});

test('plot turns go strong; confront stays fast at low effort', () => {
  assert.equal(route({ intent: 'plot' }, s('normal'), null, DEFAULT_CONFIG).lane, 'strong');
  assert.equal(route({ intent: 'plot' }, s('low'), null, DEFAULT_CONFIG).lane, 'strong'); // 0.85 >= 0.73
  assert.equal(route({ intent: 'confront' }, s('low'), null, DEFAULT_CONFIG).lane, 'fast');
});

test('effort lowers the threshold', () => {
  assert.ok(thresholdFor('max') < thresholdFor('high'));
  assert.ok(thresholdFor('high') < thresholdFor('normal'));
  assert.ok(thresholdFor('normal') < thresholdFor('low'));
  assert.equal(route({ intent: 'trade' }, s('max'), null, DEFAULT_CONFIG).lane, 'strong');
  assert.equal(route({ intent: 'trade' }, s('normal'), null, DEFAULT_CONFIG).lane, 'fast');
});

test('player, typed text, grudges and escalation add importance', () => {
  const base = scoreImportance({ intent: 'small_talk' }).score;
  const more = scoreImportance({ intent: 'small_talk', involvesPlayer: true, playerText: 'hi', grudgeWeight: 0.5, escalated: true }).score;
  assert.ok(Math.abs(more - (base + 0.15 + 0.1 + 0.1 + 0.5)) < 1e-9);
});

test('budget guard raises the bar when spend runs hot', () => {
  assert.equal(budgetBump({ perHourUsd: 2, budgetPerHourUsd: 3 }), 0);
  assert.ok(budgetBump({ perHourUsd: 4.5, budgetPerHourUsd: 3 }) > 0.1);
  assert.equal(budgetBump({ perHourUsd: 30, budgetPerHourUsd: 3 }), 0.3);
  const hot = route({ intent: 'react_player', involvesPlayer: true }, s('normal'), { perHourUsd: 30, budgetPerHourUsd: 3 }, DEFAULT_CONFIG);
  assert.equal(hot.lane, 'fast');
});

test('modes pick the right models', () => {
  const two = route({ intent: 'plot' }, s('normal', 'two-lane'), null, DEFAULT_CONFIG);
  assert.equal(two.model, DEFAULT_CONFIG.models.strong);
  assert.equal(route({ intent: 'muse' }, s('normal', 'two-lane'), null, DEFAULT_CONFIG).model, DEFAULT_CONFIG.models.fast);
  assert.equal(route({ intent: 'plot' }, s('normal', 'auto'), null, DEFAULT_CONFIG).model, 'auto');
  assert.equal(route({ intent: 'plot' }, s('normal', 'fast-only'), null, DEFAULT_CONFIG).lane, 'fast');
  assert.equal(route({ intent: 'muse' }, s('normal', 'strong-only'), null, DEFAULT_CONFIG).lane, 'strong');
  assert.equal(route({ intent: 'vote' }, s('low', 'auto'), null, DEFAULT_CONFIG).lane, 'strong');
});

test('Economy and Mixed village use Auto for high stakes and missing model configuration', () => {
  for (const routing of ['economy', 'mixed']) {
    for (const intent of ['plot', 'vote']) {
      const decision = route({ intent, villagerId: 'corwin' }, s('normal', routing), null, DEFAULT_CONFIG);
      assert.equal(decision.lane, 'strong');
      assert.equal(decision.model, 'auto');
    }
    assert.equal(route({ intent: 'muse', villagerId: 'corwin' }, s('normal', routing), null, { models: {} }).model, 'auto');
  }
});
