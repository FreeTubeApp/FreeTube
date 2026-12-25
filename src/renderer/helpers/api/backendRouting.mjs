export function getInitialPlaybackBackend(backendPreference) {
  return backendPreference === 'hybrid' ? 'invidious' : backendPreference
}

export function getDataBackend(backendPreference) {
  return backendPreference === 'hybrid' ? 'local' : backendPreference
}

export function canReuseApiResults(backendPreference, apiUsed, backendFallback) {
  const expectedBackend = getDataBackend(backendPreference)
  return apiUsed === expectedBackend || (backendPreference !== 'hybrid' && backendFallback)
}

export function getPlaybackBackend(backendPreference, override) {
  return override ?? getInitialPlaybackBackend(backendPreference)
}

export function getManualSwitchTarget(activeBackend, lastAttemptedBackend, backendPreference) {
  const currentBackend = activeBackend ?? lastAttemptedBackend ?? getInitialPlaybackBackend(backendPreference)
  return currentBackend === 'invidious' ? 'local' : 'invidious'
}

export function getNextPlaybackBackend(activeBackend, attemptedBackends) {
  const nextBackend = activeBackend === 'invidious' ? 'local' : 'invidious'

  return attemptedBackends.includes(nextBackend) ? null : nextBackend
}

export function getPlaybackResumeTime(currentTime, fallbackTime = 0) {
  return Number.isFinite(currentTime) && currentTime > 0 ? Math.floor(currentTime) : fallbackTime
}

export function shouldResetPlaybackOverride(previousVideoId, nextVideoId) {
  return previousVideoId !== nextVideoId
}

export function isPlaybackRecoveryFailure(error, httpErrorCode, badHttpStatusCode, videoErrorCode, fatalSeverity) {
  const isOffline = error?.code === httpErrorCode &&
    error.data?.[1]?.message === 'Failed to fetch' &&
    typeof navigator !== 'undefined' &&
    !navigator.onLine
  const status = error?.code === badHttpStatusCode ? error.data?.[1] : null
  const errorData = Array.isArray(error?.data) ? error.data : []
  const details = [error?.message, ...errorData].join(' ').toLowerCase()

  return !isOffline && status !== 429 && (
    status === 403 ||
    error?.code === videoErrorCode ||
    error?.severity === fatalSeverity ||
    details.includes('decipher') ||
    details.includes('expired streaming url')
  )
}

export function isHybridBackend(backendPreference) {
  return backendPreference === 'hybrid'
}
