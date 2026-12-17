/**
 * Physically-based Apple Liquid Glass optical map generator.
 *
 * Computes:
 * 1. An exact 2D Signed Distance Field (SDF) rounded-rectangle convex-lens
 *    displacement map using Snell's law (refractive index n = 1.5) over a
 *    squircle edge profile y(t) = (1 - (1 - t)^4)^(1/4).
 * 2. A matching 3D Fresnel specular catchlight rim PNG derived from true surface normals
 *    and dual directional studio lighting.
 */

export interface OpticalGlassMaps {
  displacementUrl: string
  specularUrl: string
  maxDisplacement: number
  width: number
  height: number
}

export interface OpticalMapParams {
  width: number
  height: number
  radius: number
  bezelWidth: number
  thickness: number
  refractiveIndex?: number
  isDark: boolean
}

const mapCache = new Map<string, OpticalGlassMaps>()
const MAX_CACHE_ENTRIES = 96

function computeRadialSnellProfile(
  samples: number,
  bezelWidth: number,
  thickness: number,
  refractiveIndex: number
): { displacements: Float32Array; slopes: Float32Array; maxDisplacement: number } {
  const displacements = new Float32Array(samples)
  const slopes = new Float32Array(samples)
  let maxDisplacement = 0.001

  for (let i = 0; i < samples; i++) {
    const t = (i + 0.5) / samples
    const u = 1 - t
    const u3 = u * u * u
    const u4 = u3 * u
    const inside = Math.max(1e-5, 1 - u4)
    const heightNorm = Math.pow(inside, 0.25)
    const dhdt = Math.min(8, u3 / Math.pow(inside, 0.75))

    const slope = (dhdt * thickness) / Math.max(1, bezelWidth)
    slopes[i] = slope

    const alpha = Math.atan(slope)
    const sinTheta2 = Math.min(0.999, Math.sin(alpha) / refractiveIndex)
    const beta = Math.asin(sinTheta2)
    const deflection = alpha - beta

    const d = heightNorm * thickness * Math.tan(deflection)
    displacements[i] = d
    if (d > maxDisplacement) maxDisplacement = d
  }

  return { displacements, slopes, maxDisplacement }
}

export function getOpticalGlassMaps(params: OpticalMapParams): OpticalGlassMaps | null {
  if (typeof document === 'undefined') return null
  const w = Math.max(16, Math.round(params.width / 4) * 4)
  const h = Math.max(16, Math.round(params.height / 4) * 4)
  const r = Math.max(2, Math.min(params.radius, Math.floor(Math.min(w, h) / 2)))
  const bezel = Math.max(4, Math.min(params.bezelWidth, Math.floor(Math.min(w, h) / 2)))
  const thickness = Math.max(4, params.thickness)
  const ior = params.refractiveIndex ?? 1.5

  const key = `${w}x${h}:${r}:${bezel}:${thickness}:${ior}:${params.isDark ? 'd' : 'l'}`
  const cached = mapCache.get(key)
  if (cached) return cached

  const scale = w * h > 220_000 ? 0.5 : 1
  const cw = Math.max(16, Math.round(w * scale))
  const ch = Math.max(16, Math.round(h * scale))
  const cr = r * scale
  const cBezel = bezel * scale

  const samples = 128
  const { displacements, slopes, maxDisplacement } = computeRadialSnellProfile(
    samples,
    bezel,
    thickness,
    ior
  )

  const dispCanvas = document.createElement('canvas')
  dispCanvas.width = cw
  dispCanvas.height = ch
  const dispCtx = dispCanvas.getContext('2d')
  if (!dispCtx) return null

  const specCanvas = document.createElement('canvas')
  specCanvas.width = cw
  specCanvas.height = ch
  const specCtx = specCanvas.getContext('2d')
  if (!specCtx) return null

  const dispImg = dispCtx.createImageData(cw, ch)
  const specImg = specCtx.createImageData(cw, ch)
  const dData = dispImg.data
  const sData = specImg.data

  const halfW = cw * 0.5
  const halfH = ch * 0.5
  const innerHalfW = Math.max(0, halfW - cr)
  const innerHalfH = Math.max(0, halfH - cr)

  // Apple macOS Tahoe 26 dual-corner Fresnel studio lighting:
  // luminous top-left specular arc + opposing bottom-right caustic lip
  const l1x = -0.62
  const l1y = -0.78
  const l2x = 0.62
  const l2y = 0.78
  const rimPeakAlpha = params.isDark ? 0.92 : 1.0
  const bouncePeakAlpha = params.isDark ? 0.48 : 0.62

  for (let py = 0; py < ch; py++) {
    const cy = py + 0.5 - halfH
    const ay = Math.abs(cy)
    const qy = ay - innerHalfH

    for (let px = 0; px < cw; px++) {
      const cx = px + 0.5 - halfW
      const ax = Math.abs(cx)
      const qx = ax - innerHalfW

      const idx = (py * cw + px) * 4

      const ox = qx > 0 ? qx : 0
      const oy = qy > 0 ? qy : 0
      const outLen = Math.hypot(ox, oy)
      const inDist = Math.min(Math.max(qx, qy), 0)
      const sdf = outLen + inDist - cr
      const distFromEdge = -sdf

      if (distFromEdge <= 0 || distFromEdge >= cBezel) {
        dData[idx] = 128
        dData[idx + 1] = 128
        dData[idx + 2] = 128
        dData[idx + 3] = 255
        sData[idx + 3] = 0
        continue
      }

      let nx = 0
      let ny = 0
      if (outLen > 1e-4) {
        nx = (cx >= 0 ? ox : -ox) / outLen
        ny = (cy >= 0 ? oy : -oy) / outLen
      } else if (qx > qy) {
        nx = cx >= 0 ? 1 : -1
      } else {
        ny = cy >= 0 ? 1 : -1
      }

      const t = distFromEdge / cBezel
      const lutIdx = Math.min(samples - 1, Math.max(0, Math.floor(t * samples)))
      const magNorm = displacements[lutIdx] / maxDisplacement

      const dx = -nx * magNorm
      const dy = -ny * magNorm

      dData[idx] = Math.max(0, Math.min(255, Math.round(128 + dx * 127)))
      dData[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + dy * 127)))
      dData[idx + 2] = 128
      dData[idx + 3] = 255

      // Razor-bright crystalline lip at outer 1.5px + smooth curved-bevel specular dome
      const slope = slopes[lutIdx]
      const cosA = 1 / Math.sqrt(1 + slope * slope)
      const fresnel = Math.pow(Math.max(0, 1 - cosA), 1.25)
      const razorLip = Math.exp(-distFromEdge * 1.05)
      const softBevel = Math.exp(-t * 3.1)

      const dot1 = Math.max(0, nx * l1x + ny * l1y)
      const dot2 = Math.max(0, nx * l2x + ny * l2y)
      const directional = Math.pow(dot1, 1.1) * rimPeakAlpha + Math.pow(dot2, 1.35) * bouncePeakAlpha

      const rim =
        razorLip * (0.18 + directional * 0.82) +
        softBevel * fresnel * (0.08 + directional * 0.55)
      const alpha = Math.max(0, Math.min(255, Math.round(rim * 255)))
      sData[idx] = 255
      sData[idx + 1] = 255
      sData[idx + 2] = 255
      sData[idx + 3] = alpha
    }
  }

  dispCtx.putImageData(dispImg, 0, 0)
  specCtx.putImageData(specImg, 0, 0)

  const result: OpticalGlassMaps = {
    displacementUrl: dispCanvas.toDataURL('image/png'),
    specularUrl: specCanvas.toDataURL('image/png'),
    maxDisplacement,
    width: w,
    height: h
  }

  if (mapCache.size >= MAX_CACHE_ENTRIES) {
    const oldest = mapCache.keys().next().value
    if (oldest !== undefined) mapCache.delete(oldest)
  }
  mapCache.set(key, result)
  return result
}
