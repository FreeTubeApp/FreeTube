import assert from 'node:assert/strict'
import test from 'node:test'

import {
  canReuseApiResults,
  getInitialPlaybackBackend,
  getDataBackend,
  getManualSwitchTarget,
  getNextPlaybackBackend,
  getPlaybackBackend,
  getPlaybackResumeTime,
  isPlaybackRecoveryFailure,
  isHybridBackend,
  shouldResetPlaybackOverride,
} from '../src/renderer/helpers/api/backendRouting.mjs'

test('Hybrid uses Local for data by default and starts playback on Invidious', () => {
  assert.equal(isHybridBackend('hybrid'), true)
  assert.equal(getDataBackend('hybrid'), 'local')
  assert.equal(getInitialPlaybackBackend('hybrid'), 'invidious')
})

test('standalone API modes keep their configured playback backend', () => {
  assert.equal(getInitialPlaybackBackend('local'), 'local')
  assert.equal(getInitialPlaybackBackend('invidious'), 'invidious')
  assert.equal(getDataBackend('local'), 'local')
  assert.equal(getDataBackend('invidious'), 'invidious')
})

test('Hybrid search cache only reuses Local API results', () => {
  assert.equal(canReuseApiResults('hybrid', 'local', false), true)
  assert.equal(canReuseApiResults('hybrid', 'invidious', true), false)
  assert.equal(canReuseApiResults('local', 'invidious', true), true)
})

test('playback fallback switches once and refuses a repeated backend cycle', () => {
  assert.equal(getNextPlaybackBackend('invidious', ['invidious']), 'local')
  assert.equal(getNextPlaybackBackend('local', ['invidious', 'local']), null)
})

test('manual switching uses the active backend and remains an isolated per-video override', () => {
  assert.equal(getManualSwitchTarget('invidious', 'local', 'hybrid'), 'local')
  assert.equal(getPlaybackBackend('hybrid', 'local'), 'local')
  assert.equal(shouldResetPlaybackOverride('video-a', 'video-b'), true)
  assert.equal(shouldResetPlaybackOverride('video-a', 'video-a'), false)
})

test('playback resume uses the last valid time and falls back when unavailable', () => {
  assert.equal(getPlaybackResumeTime(31.8, 8), 31)
  assert.equal(getPlaybackResumeTime(Number.NaN, 8), 8)
  assert.equal(getPlaybackResumeTime(0, 8), 8)
})

test('HTTP 403, deciphering failures, and fatal errors request recovery', () => {
  const codes = { BAD_HTTP_STATUS: 1, VIDEO_ERROR: 2, CRITICAL: 3 }

  assert.equal(isPlaybackRecoveryFailure({ code: 1, data: [null, 403] }, 0, 1, 2, 3), true)
  assert.equal(isPlaybackRecoveryFailure({ message: 'URL deciphering failed' }, 0, 1, 2, 3), true)
  assert.equal(isPlaybackRecoveryFailure({ code: 2 }, 0, 1, 2, 3), true)
  assert.equal(isPlaybackRecoveryFailure({ code: 4, severity: codes.CRITICAL }, 0, 1, 2, 3), true)
  assert.equal(isPlaybackRecoveryFailure({ code: 1, data: [null, 429], severity: codes.CRITICAL }, 0, 1, 2, 3), false)
})
