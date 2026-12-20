import type { Band } from '../types'

const BANDS: Array<{ band: Band; label: string }> = [
  { band: 1, label: 'Uncommon' },
  { band: 2, label: 'Rare' },
  { band: 3, label: 'Obscure' },
]

export function RarityControl({ band, onChange }: { band: Band; onChange: (band: Band) => void }) {
  return (
    <div className="rarity" role="group" aria-label="Rarity">
      {BANDS.map((item) => (
        <button
          key={item.band}
          type="button"
          aria-pressed={band === item.band}
          onClick={() => onChange(item.band)}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
