const DISTRACTION_LOG_PREFIX = 'focus-distraction-log:'
const blockedDomain = new URLSearchParams(location.search).get('d')

async function logBlockedAttempt() {
  if (typeof chrome === 'undefined' || !chrome.storage?.local) return

  try {
    const { focusBlocking } = await chrome.storage.local.get('focusBlocking')
    if (!focusBlocking?.isActive || !focusBlocking?.sessionId) return

    const storageKey = `${DISTRACTION_LOG_PREFIX}${focusBlocking.sessionId}`
    const current = await chrome.storage.local.get(storageKey)
    const attempts = Array.isArray(current[storageKey]) ? current[storageKey] : []
    const domain = blockedDomain || 'blocked site'
    const now = Date.now()
    const lastAttempt = attempts[attempts.length - 1]

    if (lastAttempt && lastAttempt.domain === domain && now - lastAttempt.attemptedAt < 2000) {
      return
    }

    attempts.push({
      domain,
      attemptedAt: now,
    })

    await chrome.storage.local.set({ [storageKey]: attempts })
  } catch {
    // Ignore logging failures on the blocked page.
  }
}

function renderBlockedContext() {
  const domain = blockedDomain || 'This site'
  const domainChip = document.getElementById('domain-chip')
  const domainHeadline = document.getElementById('blocked-domain')
  const currentTime = document.getElementById('current-time')

  if (domainChip) {
    domainChip.textContent = domain
  }

  if (domainHeadline) {
    domainHeadline.textContent = domain
  }

  if (currentTime) {
    const now = new Date()
    const hh = String(now.getHours()).padStart(2, '0')
    const mm = String(now.getMinutes()).padStart(2, '0')
    currentTime.textContent = `${hh}:${mm} local`
  }
}

renderBlockedContext()
void logBlockedAttempt()
