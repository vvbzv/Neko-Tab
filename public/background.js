// Background service worker for Focus Mode site blocking

const RULE_ID_START = 1000
let rulesChain = Promise.resolve()

loadFocusBlockingState()

// Command shortcut handlers
chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === 'open-startup-sites') {
    // Read fresh from disk each time — service worker may have cached stale state
    const all = await chrome.storage.local.get(null)
    const sitesRaw = all.neko_startup_sites
    const enabled = all.neko_startup_enabled

    if (!enabled) return

    const sites = Array.isArray(sitesRaw) ? sitesRaw : []
    if (sites.length === 0) return

    // Show the card instead of opening directly — user confirms from the launcher
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (activeTab?.id != null) {
      void chrome.tabs.sendMessage(activeTab.id, { type: 'neko-show-startup-card' }).catch(() => {
        // Tab may not have a listener — that's fine
      })
    }
    return
  }

  if (command === 'open-palette') {
    let targetTab = tab
    if (!targetTab?.id) {
      const [active] = await chrome.tabs.query({ active: true, currentWindow: true })
      targetTab = active
    }
    if (!targetTab?.id) return
    const tabId = targetTab.id

    void chrome.tabs.sendMessage(tabId, { type: 'neko-open-palette' }).catch(() => {
      // No content script in this tab yet — inject it; it opens the palette on load.
      void chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] }).catch(() => {
        // Restricted pages (chrome://, extension pages) cannot be injected.
      })
    })
    return
  }
})

// Listen for changes to focus blocking state
chrome.storage.local.onChanged.addListener((changes) => {
  if (changes.focusBlocking) {
    const { isActive, blockedDomains } = changes.focusBlocking.newValue || { isActive: false, blockedDomains: [] }
    void updateBlockingRules(isActive, blockedDomains)
  }
})

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'neko-get-tabs') {
    void (async () => {
      try {
        const windows = await chrome.windows.getAll({ populate: true })
        const tabs = []
        for (const win of windows) {
          if (win.tabs) {
            for (const tab of win.tabs) {
              if (tab.id && tab.url && !tab.url.startsWith('chrome://') && !tab.url.startsWith('chrome-extension://')) {
                tabs.push({
                  id: tab.id,
                  title: tab.title || tab.url,
                  url: tab.url,
                  favicon: tab.favIconUrl,
                  windowId: win.id || 0,
                })
              }
            }
          }
        }
        sendResponse({ tabs })
      } catch (error) {
        sendResponse({ tabs: [], error: error instanceof Error ? error.message : String(error) })
      }
    })()
    return true
  }

  if (message?.type === 'neko-activate-tab') {
    void (async () => {
      try {
        await chrome.tabs.update(message.tabId, { active: true })
        await chrome.windows.update(message.windowId, { focused: true })
        sendResponse({ ok: true })
      } catch (error) {
        sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) })
      }
    })()
    return true
  }

  // Content scripts can't call chrome.search, so the Alt+K palette asks us to run the search.
  if (message?.type === 'neko-search' && typeof message.text === 'string') {
    void chrome.search.query({ text: message.text, disposition: 'NEW_TAB' })
      .then(() => sendResponse({ ok: true }))
      .catch((error) => sendResponse({ ok: false, error: error instanceof Error ? error.message : String(error) }))
    return true
  }

  if (message?.type === 'neko-focus-session-complete') {
    void chrome.notifications.create({
      type: 'basic',
      iconUrl: 'icon128.png',
      title: 'Focus session complete!',
      message: 'Great job. Take a break.',
    })
    sendResponse({ ok: true })
    return true
  }
})

async function loadFocusBlockingState() {
  try {
    const { focusBlocking } = await chrome.storage.local.get('focusBlocking')
    const isActive = Boolean(focusBlocking?.isActive)
    const blockedDomains = Array.isArray(focusBlocking?.blockedDomains) ? focusBlocking.blockedDomains : []
    await updateBlockingRules(isActive, blockedDomains)
  } catch (error) {
    console.error('Failed to load focus blocking state:', error)
  }
}

function normalizeDomain(domain) {
  if (typeof domain !== 'string') return ''

  const host = domain
    .trim()
    .toLowerCase()
    .replace(/^(https?:\/\/)?(www\.)?/, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.+$/, '')

  try {
    return new URL(`http://${host}`).hostname
  } catch {
    return ''
  }
}

function updateBlockingRules(isActive, blockedDomains) {
  const normalizedDomains = Array.from(
    new Set((Array.isArray(blockedDomains) ? blockedDomains : []).map(normalizeDomain).filter(Boolean))
  )

  const rules = isActive
    ? normalizedDomains.map((domain, index) => ({
        id: RULE_ID_START + index,
        priority: 1,
        action: {
          type: 'redirect',
          redirect: {
            extensionPath: `/blocked.html?d=${encodeURIComponent(domain)}`
          }
        },
        condition: {
          requestDomains: [domain],
          resourceTypes: ['main_frame']
        }
      }))
    : []

  // Serialize rule updates so overlapping clear/add batches cannot interleave.
  rulesChain = rulesChain
    .then(async () => {
      const existingRules = await chrome.declarativeNetRequest.getDynamicRules()
      await chrome.declarativeNetRequest.updateDynamicRules({
        removeRuleIds: existingRules.map(rule => rule.id),
        addRules: rules
      })
    })
    .catch(console.error)

  return rulesChain
}
