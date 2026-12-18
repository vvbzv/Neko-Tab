const BACKUP_PREFIXES = ['neko-', 'startpage-', 'activity_data', 'pomodoro-', 'blocked-', 'custom-']

const isManagedKey = (key: string) => BACKUP_PREFIXES.some(p => key.startsWith(p))

/**
 * Export all relevant localStorage keys as a JSON file
 * Performance: O(N) single-pass iteration.
 */
export function exportSettings() {
  try {
    const backup: Record<string, string | null> = {}

    Object.keys(localStorage).forEach(key => {
      if (isManagedKey(key)) {
        backup[key] = localStorage.getItem(key)
      }
    })

    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `neko-tab-backup-${new Date().toISOString().split('T')[0]}.json`
    document.body.appendChild(a)
    a.click()

    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 100)
  } catch (e) {
    console.error('Failed to export settings:', e)
  }
}

/**
 * Import settings from a JSON string and reload the page
 * Performance: Single-pass cleanup and insertion.
 */
export function importSettings(jsonString: string): boolean {
  const data: Record<string, string> = {}
  try {
    const parsed: unknown = JSON.parse(jsonString)
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return false
    for (const [key, value] of Object.entries(parsed)) {
      if (!isManagedKey(key) || typeof value !== 'string') return false
      data[key] = value
    }
    if (!('startpage-settings' in data)) return false
    JSON.parse(data['startpage-settings'])
  } catch (e) {
    console.error('Failed to import settings:', e)
    return false
  }

  // Snapshot current managed keys so a failed write can be rolled back
  const snapshot: Record<string, string> = {}
  Object.keys(localStorage).forEach(key => {
    if (isManagedKey(key)) {
      const value = localStorage.getItem(key)
      if (value !== null) snapshot[key] = value
    }
  })

  try {
    Object.keys(localStorage).forEach(key => {
      if (isManagedKey(key)) localStorage.removeItem(key)
    })

    Object.entries(data).forEach(([key, value]) => {
      localStorage.setItem(key, value)
    })
  } catch (e) {
    try {
      Object.keys(localStorage).forEach(key => {
        if (isManagedKey(key)) localStorage.removeItem(key)
      })
      Object.entries(snapshot).forEach(([key, value]) => {
        localStorage.setItem(key, value)
      })
    } catch (restoreError) {
      console.error('Failed to restore settings snapshot:', restoreError)
    }
    console.error('Failed to import settings:', e)
    return false
  }

  window.location.reload()
  return true
}
