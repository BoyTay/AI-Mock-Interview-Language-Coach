import { useEffect, useState } from 'react'

const MEDIUM = '(min-width: 768px)'
const WIDE = '(min-width: 1024px)'

function currentBand() {
  if (typeof window === 'undefined' || !window.matchMedia) return 'wide'
  if (window.matchMedia(WIDE).matches) return 'wide'
  return window.matchMedia(MEDIUM).matches ? 'medium' : 'narrow'
}

/** The layout band for the window width: 'narrow' (< 768 px), 'medium' (768–1023 px) or 'wide' (≥ 1024 px). */
export default function useViewportBand() {
  const [band, setBand] = useState(currentBand)
  useEffect(() => {
    const lists = [MEDIUM, WIDE].map((query) => window.matchMedia(query))
    const update = () => setBand(currentBand())
    lists.forEach((list) => list.addEventListener('change', update))
    update()
    return () => lists.forEach((list) => list.removeEventListener('change', update))
  }, [])
  return band
}
