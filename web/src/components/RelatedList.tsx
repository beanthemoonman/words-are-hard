import type { RelatedLink } from '../types'

export function RelatedList({
  related,
  onFollow,
}: {
  related: RelatedLink[]
  onFollow: (slug: string) => void
}) {
  if (related.length === 0) return null
  return (
    <section className="related-block" aria-label="Related words">
      <div className="related-heading">Related</div>
      <div className="related-list">
        {related.map((link, index) => (
          <button
            key={`${link.slug}-${link.kind}-${index}`}
            type="button"
            className="related-item"
            onClick={() => onFollow(link.slug)}
          >
            <span className="related-word">{link.slug}</span>
            <span className="kind">{link.kind}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
