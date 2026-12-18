// Types for the parts of pond.js that Neko Tab uses; the script itself assigns window.AsciiKoi.
export {}

interface KoiBox {
  left: number
  top: number
  right: number
  bottom: number
}

interface KoiPalette {
  water: string
  ink: string
  accent: string
  koiLight: string
  koiDark: string
  dark: boolean
}

interface KoiPondOptions {
  canvas: HTMLCanvasElement
  palette: () => KoiPalette
  calm?: boolean
  glyphOnly?: boolean
  orbit?: boolean
  most?: number
  size?: number
  keepOut?: () => KoiBox | null
  dim?: () => KoiBox | null
  dpr?: () => number
  fps?: number
}

interface KoiPond {
  size(width: number, height: number): void
  start(): void
  stop(): void
  pause(paused?: boolean): boolean
}

declare global {
  interface Window {
    AsciiKoi: { createPond(options: KoiPondOptions): KoiPond }
  }
}
