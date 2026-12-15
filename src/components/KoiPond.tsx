import { useEffect, useRef } from 'react'
import '../vendor/ascii-koi/pond.js'

// The koi circle outside everything from the clock down to the bookmarks, and fade if they ever reach it.
// The visible blocks, not .content-section or .links-column: those are wider than what they hold,
// and their empty space would squeeze the koi.
function textZone() {
  const rects = ['.center-section', '.ascii-column', '.bookmarks-container']
    .map(selector => document.querySelector(selector)?.getBoundingClientRect())
    .filter((rect): rect is DOMRect => !!rect && rect.width > 0 && rect.height > 0)
  if (!rects.length) return null
  return {
    left: Math.min(...rects.map(r => r.left)),
    top: Math.min(...rects.map(r => r.top)),
    right: Math.max(...rects.map(r => r.right)),
    bottom: Math.max(...rects.map(r => r.bottom)),
  }
}

export function KoiPond({ colour }: { colour: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const pond = window.AsciiKoi.createPond({
      canvas: canvasRef.current!,
      // No reduce flag: choosing an animated theme is the opt-in, as with the other animated themes.
      calm: true,
      glyphOnly: true,
      orbit: true,
      // A few koi read as a pond; a full shoal crowds the lanes round the text.
      most: 4,
      size: 0.9,
      palette: () => ({ water: '#000000', ink: '#e6e6e6', accent: '#e8784f', koiLight: '#ece6da', koiDark: '#3a3632', dark: true }),
      keepOut: textZone,
      dim: textZone,
    })
    const onResize = () => pond.size(innerWidth, innerHeight)
    // A hidden tab should cost nothing.
    const onVisibility = () => pond.pause(document.hidden)
    onResize()
    pond.start()
    addEventListener('resize', onResize)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      pond.stop()
      removeEventListener('resize', onResize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{
        position: 'fixed',
        inset: 0,
        width: '100%',
        height: '100%',
        zIndex: -1,
        pointerEvents: 'none',
        display: 'block',
        // The engine's koi are coloured; the grey theme shows them in black and grey.
        filter: colour ? 'none' : 'grayscale(1) brightness(0.7)',
      }}
    />
  )
}
