import { StrictMode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { CommandPalette } from './components/CommandPalette'
import paletteStyles from './styles/command-palette.css?inline'

declare global {
  interface Window {
    __nekoPalette?: () => void
  }
}

let root: Root | null = null
let container: HTMLDivElement | null = null
let isOpen = false

function mount() {
  if (container) {
    destroy()
  }

  container = document.createElement('div')
  container.id = 'neko-palette-root'
  // Host element must cover viewport for fixed-position children inside shadow DOM
  container.style.cssText = 'position:fixed;inset:0;z-index:2147483647;pointer-events:none;'

  // Keep host-page shortcuts from seeing keystrokes typed in the palette
  for (const t of ['keydown', 'keyup', 'keypress']) {
    container.addEventListener(t, e => e.stopPropagation())
  }

  const shadow = container.attachShadow({ mode: 'open' })

  // Inject CSS into shadow root
  const style = document.createElement('style')
  style.textContent = paletteStyles
  shadow.appendChild(style)

  // Mount point for React portals
  const mountPoint = document.createElement('div')
  mountPoint.id = 'neko-palette-mount'
  shadow.appendChild(mountPoint)

  document.body.appendChild(container)

  root = createRoot(mountPoint)
  root.render(
    <StrictMode>
      <CommandPalette
        context="content"
        portalContainer={mountPoint}
        initialOpen
        onClose={() => { destroy() }}
      />
    </StrictMode>
  )

  isOpen = true

  // Auto-open the palette input after mount
  setTimeout(() => {
    const input = shadow?.querySelector('.cp-input') as HTMLInputElement | null
    if (input) {
      input.focus()
    }
  }, 50)
}

function destroy() {
  if (root) {
    root.unmount()
    root = null
  }
  if (container) {
    container.remove()
    container = null
  }
  isOpen = false
}

function toggle() {
  if (isOpen) {
    destroy()
  } else {
    mount()
  }
}

const existing = window.__nekoPalette
if (existing) {
  // Injected again — toggle the existing palette instead of registering a second listener
  existing()
} else {
  window.__nekoPalette = toggle

  // Listen for open/close messages from background (chrome.commands handler)
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.type === 'neko-open-palette') {
      toggle()
      sendResponse({ ok: true })
      return true
    }
  })

  mount()
}
