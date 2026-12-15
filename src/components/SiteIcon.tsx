import { useState } from 'react'

interface SiteIconProps {
  url: string
  title: string
  size?: number
}

// Ordered candidates: the site's own favicon covers sites never visited (no third party involved),
// the browser cache covers sites that declare their icon only in HTML.
function faviconSources(url: string): string[] {
  let target: URL
  try {
    target = new URL(url)
  } catch {
    return []
  }
  if (target.protocol !== 'http:' && target.protocol !== 'https:') return []

  const sources = [`${target.origin}/favicon.ico`]
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    sources.push(`${chrome.runtime.getURL('_favicon/')}?pageUrl=${encodeURIComponent(target.origin)}&size=32`)
  }
  return sources
}

export function SiteIcon({ url, title, size = 16 }: SiteIconProps) {
  const [attempt, setAttempt] = useState(0)
  const faviconUrl = faviconSources(url)[attempt]

  if (!faviconUrl) {
    const letter = (title.trim()[0] || '?').toUpperCase()
    return (
      <span
        className="site-icon-letter"
        style={{ width: size, height: size, fontSize: size * 0.6 }}
        aria-hidden="true"
      >
        {letter}
      </span>
    )
  }

  return (
    <img
      className="site-icon-img"
      src={faviconUrl}
      width={size}
      height={size}
      alt=""
      loading="lazy"
      onError={() => setAttempt((a) => a + 1)}
    />
  )
}
