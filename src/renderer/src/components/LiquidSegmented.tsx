import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { LiquidGlass } from './LiquidGlass'

export interface SegmentedOption<T extends string> {
  value: T
  label: string
  icon?: ReactNode
}

interface LiquidSegmentedProps<T extends string> {
  options: Array<SegmentedOption<T>>
  value: T
  onChange: (value: T) => void
  floating?: boolean
  size?: 'sm' | 'md'
  className?: string
}

export function LiquidSegmented<T extends string>({
  options,
  value,
  onChange,
  floating = true,
  size = 'md',
  className = ''
}: LiquidSegmentedProps<T>) {
  const containerRef = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<Map<string, HTMLButtonElement>>(new Map())
  const [thumb, setThumb] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false
  })

  useLayoutEffect(() => {
    const updateThumb = () => {
      const container = containerRef.current
      const activeBtn = itemRefs.current.get(value)
      if (!container || !activeBtn) return
      const cRect = container.getBoundingClientRect()
      const bRect = activeBtn.getBoundingClientRect()
      setThumb({
        left: bRect.left - cRect.left,
        width: bRect.width,
        ready: true
      })
    }

    updateThumb()
    const observer = new ResizeObserver(updateThumb)
    if (containerRef.current) observer.observe(containerRef.current)
    return () => observer.disconnect()
  }, [value, options])

  const padClass = size === 'sm' ? 'px-2 py-1 text-[11px]' : 'px-3.5 py-1.5 text-[12px]'

  const inner = (
    <div ref={containerRef} className="relative flex items-center p-[3px]">
      {/* Exact sub-pixel gliding Apple Liquid Lens thumb */}
      {thumb.ready && (
        <div
          aria-hidden="true"
          className="liquid-segment-thumb pointer-events-none absolute bottom-[3px] left-0 top-[3px] rounded-full"
          style={{
            transform: `translate3d(${thumb.left}px, 0, 0)`,
            width: `${thumb.width}px`
          }}
        />
      )}

      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            ref={(el) => {
              if (el) itemRefs.current.set(opt.value, el)
              else itemRefs.current.delete(opt.value)
            }}
            onClick={() => onChange(opt.value)}
            className={`relative z-10 flex flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-full font-medium transition-colors duration-200 ${padClass} ${
              active
                ? 'text-[var(--ink)]'
                : 'text-[var(--ink-glass-muted)] hover:text-[var(--ink)]'
            }`}
          >
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        )
      })}
    </div>
  )

  if (floating) {
    return (
      <LiquidGlass variant="pill" radius={999} className={`inline-block ${className}`}>
        {inner}
      </LiquidGlass>
    )
  }

  return <div className={`apple-segment-track rounded-full ${className}`}>{inner}</div>
}
