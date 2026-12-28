import { useEffect, useRef } from 'react'
import { cn } from '../lib/cn'
import { useTheme } from '../lib/theme'

const HEADROOM = 64 // room above the first line for its tallest crest
const GAP = 12

const channels = (name) =>
  getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim()
    .split(/\s+/)
    .map(Number)

/**
 * The sea, drawn as stacked sound waves. Each line hides what is behind it, so
 * whatever sits under the canvas looks half sunk. The water swells under the
 * pointer. It rests off screen, and stands still for reduced motion.
 */
export default function Sea({ className }) {
  const ref = useRef(null)
  const { resolved } = useTheme()

  useEffect(() => {
    const canvas = ref.current
    const ink = canvas?.getContext?.('2d')
    if (!ink || typeof ResizeObserver !== 'function') return undefined

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const ground = channels('--canvas')
    const crest = channels('--accent')
    const pointer = { x: -9999, y: 0, pull: 0 }
    let width = 0
    let height = 0
    let frame = 0
    let visible = true

    const draw = (time) => {
      const t = still ? 0 : time / 1600
      pointer.pull *= 0.97
      ink.clearRect(0, 0, width, height)
      const rows = Math.max(1, Math.floor((height - HEADROOM) / GAP))
      const calm = Math.min(1, 0.45 + width / 2200) // smaller waves on small screens
      for (let row = 0; row < rows; row += 1) {
        const base = HEADROOM + row * GAP
        const depth = row / rows
        ink.beginPath()
        for (let x = -4; x <= width + 4; x += 4) {
          const envelope = 0.25 + Math.sin((x / width) * Math.PI) ** 2
          const chop = Math.abs(Math.sin(x * 0.0193 + row * 1.7 + t * 0.7) * Math.sin(x * 0.047 - row * 0.9)) ** 2.2
          let lift = (Math.sin(x * 0.011 + row * 0.62 + t) * 7 + envelope * chop * 46) * calm
          const away = (x - pointer.x) ** 2 + ((base - pointer.y) * 2) ** 2
          lift += 26 * pointer.pull * Math.exp(-away / 9000)
          if (x < 0) ink.moveTo(x, base - lift)
          else ink.lineTo(x, base - lift)
        }
        ink.lineTo(width + 20, height + 20)
        ink.lineTo(-20, height + 20)
        ink.closePath()
        ink.fillStyle = `rgb(${ground.join(' ')})`
        ink.fill()
        ink.strokeStyle = `rgb(${crest.map((value, index) => Math.round(value + (ground[index] - value) * depth * 0.82)).join(' ')})`
        ink.lineWidth = 1.7
        ink.stroke()
      }
      if (!still && visible) frame = requestAnimationFrame(draw)
    }
    const restart = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(draw)
    }

    const sizes = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width
      height = entry.contentRect.height
      const density = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(width * density)
      canvas.height = Math.round(height * density)
      ink.setTransform(density, 0, 0, density, 0, 0)
      restart()
    })
    sizes.observe(canvas)

    const views = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      if (visible) restart()
    })
    views.observe(canvas)

    const onMove = (event) => {
      if (event.pointerType === 'touch') return
      const box = canvas.getBoundingClientRect()
      pointer.x = event.clientX - box.left
      pointer.y = event.clientY - box.top
      pointer.pull = 1
    }
    if (!still) window.addEventListener('pointermove', onMove, { passive: true })

    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
      views.disconnect()
      window.removeEventListener('pointermove', onMove)
    }
  }, [resolved])

  // The canvas is taken out of the flow: its pixel size must not stretch the box it is measured from.
  return (
    <div className={cn('relative', className)} aria-hidden="true">
      <canvas ref={ref} className="absolute inset-0 h-full w-full" />
    </div>
  )
}
