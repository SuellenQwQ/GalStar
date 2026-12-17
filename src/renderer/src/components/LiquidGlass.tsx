import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type ReactNode
} from 'react'
import { useAppStore } from '../store/useAppStore'
import { getOpticalGlassMaps } from '../utils/liquidRefraction'

export type LiquidGlassVariant = 'sidebar' | 'bar' | 'pill' | 'orb' | 'sheet'

interface VariantPreset {
  bezelWidth: number
  thickness: number
  blurPx: number
  chromaticSpread: number
  saturate: number
  darkTint: string
  lightTint: string
  darkShadow: string
  lightShadow: string
}

const PRESETS: Record<LiquidGlassVariant, VariantPreset> = {
  sidebar: {
    bezelWidth: 22,
    thickness: 18,
    blurPx: 14,
    chromaticSpread: 0.06,
    saturate: 1.9,
    darkTint: 'rgba(26, 27, 34, 0.58)',
    lightTint: 'rgba(250, 251, 255, 0.72)',
    darkShadow:
      '0 24px 60px -14px rgba(0, 0, 0, 0.72), 0 0 0 0.5px rgba(255,255,255,0.14), inset 0 1px 0 rgba(255,255,255,0.28), inset 0 -1px 0 rgba(255,255,255,0.06)',
    lightShadow:
      '0 18px 46px -14px rgba(0, 0, 0, 0.14), 0 0 0 0.5px rgba(0,0,0,0.09), inset 0 1.5px 0 rgba(255,255,255,0.98), inset 0 -1px 0 rgba(255,255,255,0.6)'
  },
  bar: {
    bezelWidth: 18,
    thickness: 18,
    blurPx: 6,
    chromaticSpread: 0.11,
    saturate: 2.0,
    darkTint: 'rgba(24, 26, 34, 0.54)',
    lightTint: 'rgba(255, 255, 255, 0.60)',
    darkShadow:
      '0 14px 36px -8px rgba(0, 0, 0, 0.66), 0 0 0 0.5px rgba(255,255,255,0.16), inset 0 1px 0 rgba(255,255,255,0.34), inset 0 -1px 0 rgba(255,255,255,0.08)',
    lightShadow:
      '0 12px 30px -8px rgba(0, 0, 0, 0.15), 0 1px 3px rgba(0,0,0,0.06), 0 0 0 0.5px rgba(0,0,0,0.09), inset 0 1.5px 0 rgba(255,255,255,1), inset 0 -1px 0 rgba(255,255,255,0.7)'
  },
  pill: {
    bezelWidth: 16,
    thickness: 17,
    blurPx: 5.5,
    chromaticSpread: 0.11,
    saturate: 2.0,
    darkTint: 'rgba(24, 26, 34, 0.54)',
    lightTint: 'rgba(255, 255, 255, 0.62)',
    darkShadow:
      '0 12px 30px -6px rgba(0, 0, 0, 0.62), 0 0 0 0.5px rgba(255,255,255,0.18), inset 0 1px 0 rgba(255,255,255,0.36), inset 0 -1px 0 rgba(255,255,255,0.08)',
    lightShadow:
      '0 10px 26px -6px rgba(0, 0, 0, 0.15), 0 1px 2px rgba(0,0,0,0.06), 0 0 0 0.5px rgba(0,0,0,0.09), inset 0 1.5px 0 rgba(255,255,255,1), inset 0 -1px 0 rgba(255,255,255,0.7)'
  },
  orb: {
    bezelWidth: 12,
    thickness: 14,
    blurPx: 4,
    chromaticSpread: 0.12,
    saturate: 2.05,
    darkTint: 'rgba(20, 22, 30, 0.48)',
    lightTint: 'rgba(255, 255, 255, 0.66)',
    darkShadow:
      '0 12px 28px -5px rgba(0, 0, 0, 0.65), 0 0 0 0.5px rgba(255,255,255,0.24), inset 0 1px 0 rgba(255,255,255,0.44)',
    lightShadow:
      '0 10px 24px -5px rgba(0, 0, 0, 0.22), 0 0 0 0.5px rgba(0,0,0,0.1), inset 0 1.5px 0 rgba(255,255,255,1)'
  },
  sheet: {
    bezelWidth: 20,
    thickness: 15,
    blurPx: 16,
    chromaticSpread: 0.05,
    saturate: 1.9,
    darkTint: 'rgba(24, 25, 32, 0.80)',
    lightTint: 'rgba(255, 255, 255, 0.84)',
    darkShadow:
      '0 32px 84px -16px rgba(0, 0, 0, 0.84), 0 0 0 0.5px rgba(255,255,255,0.16), inset 0 1px 0 rgba(255,255,255,0.28)',
    lightShadow:
      '0 32px 76px -16px rgba(0, 0, 0, 0.22), 0 0 0 0.5px rgba(0,0,0,0.09), inset 0 1.5px 0 rgba(255,255,255,0.98)'
  }
}

export interface LiquidGlassProps extends HTMLAttributes<HTMLDivElement> {
  variant?: LiquidGlassVariant
  radius?: number
  chromatic?: boolean
  interactive?: boolean
  children?: ReactNode
}

export function LiquidGlass({
  variant = 'pill',
  radius = 20,
  chromatic = true,
  interactive = false,
  className = '',
  style,
  children,
  onPointerMove,
  onPointerLeave,
  ...rest
}: LiquidGlassProps) {
  const rawId = useId()
  const filterId = `lg-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`
  const resolvedTheme = useAppStore((s) => s.resolvedTheme)
  const isDark = resolvedTheme === 'dark'

  const hostRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 })

  useEffect(() => {
    const el = hostRef.current
    if (!el) return
    const update = () => {
      const rect = el.getBoundingClientRect()
      const nw = Math.round(rect.width)
      const nh = Math.round(rect.height)
      setSize((prev) =>
        Math.abs(prev.w - nw) >= 2 || Math.abs(prev.h - nh) >= 2 ? { w: nw, h: nh } : prev
      )
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const preset = PRESETS[variant]

  const maps = useMemo(() => {
    if (size.w < 16 || size.h < 16) return null
    return getOpticalGlassMaps({
      width: size.w,
      height: size.h,
      radius,
      bezelWidth: preset.bezelWidth,
      thickness: preset.thickness,
      isDark
    })
  }, [size.w, size.h, radius, preset.bezelWidth, preset.thickness, isDark])

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (interactive && hostRef.current) {
        const rect = hostRef.current.getBoundingClientRect()
        const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100
        const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100
        hostRef.current.style.setProperty('--lg-mx', `${x.toFixed(1)}%`)
        hostRef.current.style.setProperty('--lg-my', `${y.toFixed(1)}%`)
        hostRef.current.style.setProperty('--lg-hover', '1')
      }
      onPointerMove?.(e)
    },
    [interactive, onPointerMove]
  )

  const handlePointerLeave = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (interactive && hostRef.current) {
        hostRef.current.style.setProperty('--lg-hover', '0')
      }
      onPointerLeave?.(e)
    },
    [interactive, onPointerLeave]
  )

  const effectiveRadius = radius >= 999 ? '9999px' : `${radius}px`
  const baseScale = maps ? Math.min(34, maps.maxDisplacement * 1.45) : 0
  const spread = preset.chromaticSpread

  const backdropStyle: CSSProperties = {
    borderRadius: effectiveRadius,
    background: isDark
      ? `linear-gradient(168deg, rgba(255,255,255,0.13) 0%, rgba(255,255,255,0.025) 38%, rgba(255,255,255,0.0) 64%, rgba(255,255,255,0.055) 100%), ${preset.darkTint}`
      : `linear-gradient(168deg, rgba(255,255,255,0.68) 0%, rgba(255,255,255,0.18) 44%, rgba(255,255,255,0.08) 70%, rgba(255,255,255,0.42) 100%), ${preset.lightTint}`,
    backdropFilter: maps
      ? `url(#${filterId}) saturate(${Math.round(preset.saturate * 100)}%) brightness(${isDark ? 1.04 : 1.02})`
      : `blur(${preset.blurPx * 1.5}px) saturate(${Math.round(preset.saturate * 100)}%)`,
    WebkitBackdropFilter: maps
      ? `url(#${filterId}) saturate(${Math.round(preset.saturate * 100)}%) brightness(${isDark ? 1.04 : 1.02})`
      : `blur(${preset.blurPx * 1.5}px) saturate(${Math.round(preset.saturate * 100)}%)`
  }

  return (
    <div
      ref={hostRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        borderRadius: effectiveRadius,
        boxShadow: isDark ? preset.darkShadow : preset.lightShadow,
        ...style
      }}
      className={`relative overflow-hidden ${interactive ? 'liquid-interactive' : ''} ${className}`}
      {...rest}
    >
      {/* Inline SVG Snell-law optical refraction + blur filter */}
      {maps && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute h-0 w-0 overflow-hidden"
          width="0"
          height="0"
        >
          <defs>
            <filter
              id={filterId}
              x="0%"
              y="0%"
              width="100%"
              height="100%"
              colorInterpolationFilters="sRGB"
            >
              <feGaussianBlur
                in="SourceGraphic"
                stdDeviation={preset.blurPx}
                result="softBackdrop"
              />
              <feImage
                href={maps.displacementUrl}
                x="0"
                y="0"
                width={maps.width}
                height={maps.height}
                preserveAspectRatio="none"
                result="dispMap"
              />
              {chromatic ? (
                <>
                  <feDisplacementMap
                    in="softBackdrop"
                    in2="dispMap"
                    scale={baseScale * (1 + spread)}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="dispR"
                  />
                  <feColorMatrix
                    in="dispR"
                    type="matrix"
                    values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
                    result="chanR"
                  />
                  <feDisplacementMap
                    in="softBackdrop"
                    in2="dispMap"
                    scale={baseScale}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="dispG"
                  />
                  <feColorMatrix
                    in="dispG"
                    type="matrix"
                    values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
                    result="chanG"
                  />
                  <feDisplacementMap
                    in="softBackdrop"
                    in2="dispMap"
                    scale={baseScale * (1 - spread)}
                    xChannelSelector="R"
                    yChannelSelector="G"
                    result="dispB"
                  />
                  <feColorMatrix
                    in="dispB"
                    type="matrix"
                    values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
                    result="chanB"
                  />
                  <feBlend in="chanR" in2="chanG" mode="screen" result="chanRG" />
                  <feBlend in="chanRG" in2="chanB" mode="screen" result="refracted" />
                </>
              ) : (
                <feDisplacementMap
                  in="softBackdrop"
                  in2="dispMap"
                  scale={baseScale}
                  xChannelSelector="R"
                  yChannelSelector="G"
                  result="refracted"
                />
              )}
            </filter>
          </defs>
        </svg>
      )}

      {/* Optical refracting glass slab */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={backdropStyle}
      />

      {/* 3D Fresnel specular catchlight bevel computed from true surface normals */}
      {maps && (
        <img
          aria-hidden="true"
          alt=""
          src={maps.specularUrl}
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-fill"
          style={{
            borderRadius: effectiveRadius,
            mixBlendMode: isDark ? 'screen' : 'normal',
            opacity: isDark ? 0.96 : 1
          }}
        />
      )}

      {/* Subtle directional Fresnel edge highlight ring */}
      <div
        aria-hidden="true"
        className="liquid-fresnel-rim pointer-events-none absolute inset-0"
        style={{ borderRadius: effectiveRadius }}
      />

      {/* Subtle pointer-tracking specular sheen */}
      {interactive && (
        <div
          aria-hidden="true"
          className="liquid-cursor-glint pointer-events-none absolute inset-0"
          style={{ borderRadius: effectiveRadius }}
        />
      )}

      {/* Razor-sharp foreground content */}
      <div className="relative z-10 h-full w-full">{children}</div>
    </div>
  )
}
