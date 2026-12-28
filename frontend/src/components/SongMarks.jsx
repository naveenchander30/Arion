import { cn } from '../lib/cn'

const MAX_MARKS = 100

/** The marks to draw for some counts: one per song, or one per few songs when there are many. */
export function markCounts(counts) {
  const total = counts.reduce((sum, count) => sum + count, 0)
  const songsPerMark = Math.max(1, Math.ceil(total / MAX_MARKS))
  return { songsPerMark, marks: counts.map((count) => Math.ceil(count / songsPerMark)) }
}

/**
 * A sync drawn as a row of marks: songs added, then songs waiting for you (tall,
 * in the accent). Decoration for numbers that are always written out next to it.
 */
export default function SongMarks({ added = 0, toReview = 0, className }) {
  const { marks } = markCounts([added, toReview])
  const total = marks.reduce((sum, count) => sum + count, 0)
  const looks = ['h-[62%] text-fg', 'h-full text-accent']
  return (
    <div className={cn('flex h-10 items-end', className)} aria-hidden="true">
      <div className="flex h-full max-w-full items-end" style={{ width: total * 6 }}>
        {marks.map((count, index) => count > 0 && <span key={index} className={cn('marks', looks[index])} style={{ '--n': count, flex: count }} />)}
      </div>
    </div>
  )
}
