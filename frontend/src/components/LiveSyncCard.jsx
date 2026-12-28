import { cn } from '../lib/cn'
import { elapsedBetween, formatCount } from '../lib/format'
import { useNow } from '../lib/useNow'
import { AlbumArt, Direction } from './brand'
import Button from './ui/Button'
import { Badge, Progress, StatusBadge } from './ui/primitives'

function Stat({ label, value }) {
  return (
    <div>
      <dt className="text-xs text-fg-subtle">{label}</dt>
      <dd className="tnum mt-0.5 text-[15px] font-semibold text-fg">{value}</dd>
    </div>
  )
}

/**
 * The sync that is running right now: what is being matched, how far along it
 * is and how the counts are moving. The current cover art, blurred, tints the
 * card. `job` is the job detail from GET /api/jobs/:id. Without `onCancel`
 * the card is display only.
 */
export default function LiveSyncCard({ job, className, staticClock = false, onCancel, cancelling = false }) {
  const now = useNow(1000, { enabled: !staticClock })
  if (!job) return null

  const queued = job.status === 'pending'
  const art = job.current_track_image_url
  const elapsed = staticClock ? null : elapsedBetween(job.started_at, null, now)
  const percent = Math.max(0, Math.min(100, job.progress_percentage || 0))

  return (
    <section
      aria-label="Sync in progress"
      className={cn('relative isolate overflow-hidden rounded-2xl border border-line bg-surface shadow-card', className)}
    >
      {art && (
        <img
          src={art}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 h-full w-full scale-150 object-cover opacity-25 blur-3xl saturate-150 transition-opacity duration-700 dark:opacity-30"
        />
      )}
      <div className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-b from-surface/40 via-surface/70 to-surface" />

      <div className="p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <StatusBadge status={job.status} className="shrink-0" />
            {job.dry_run && <Badge title="Nothing is changed">Preview</Badge>}
            <Direction short source={job.source_service} target={job.target_service} className="text-[13px] font-medium text-fg-muted" />
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            {elapsed && (
              <span className="tnum font-mono text-xs text-fg-subtle" title="Time since this sync started">
                {elapsed}
              </span>
            )}
            {onCancel && (
              <Button variant="ghost" size="sm" onClick={onCancel} loading={cancelling} className="-mr-2">
                {cancelling ? 'Stopping' : 'Cancel'}
              </Button>
            )}
          </div>
        </div>

        <div className="mt-5 flex items-center gap-4">
          <AlbumArt src={art} alt={art ? 'Album art' : ''} className="h-[72px] w-[72px] shadow-pop" rounded="rounded-xl" />
          <div className="min-w-0 flex-1" aria-live="off">
            {queued ? (
              <>
                <p className="truncate text-lg font-semibold tracking-tight text-fg">Waiting for a worker</p>
                <p className="mt-0.5 truncate text-sm text-fg-muted">The sync starts as soon as one is free.</p>
              </>
            ) : job.current_track_name ? (
              <>
                <p className="truncate text-lg font-semibold tracking-tight text-fg">{job.current_track_name}</p>
                <p className="mt-0.5 truncate text-sm text-fg-muted">{job.current_track_artist || 'Unknown artist'}</p>
                {job.current_playlist_name && (
                  <p className="mt-1 truncate text-[13px] text-fg-subtle">
                    in <span className="text-fg-muted">{job.current_playlist_name}</span>
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="truncate text-lg font-semibold tracking-tight text-fg">
                  {job.current_playlist_name ? `Opening ${job.current_playlist_name}` : 'Reading your playlists'}
                </p>
                <p className="mt-0.5 truncate text-sm text-fg-muted">Matching starts in a moment.</p>
              </>
            )}
          </div>
        </div>

        <div className="mt-6 flex items-center gap-3">
          <Progress value={percent} indeterminate={queued} label="Sync progress" />
          <span className="tnum w-10 shrink-0 text-right font-mono text-[13px] font-medium text-fg">{queued ? '—' : `${percent}%`}</span>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-line/70 sm:grid-cols-4 pt-4">
          <Stat label={job.dry_run ? 'To add' : 'Added'} value={formatCount(job.added_tracks)} />
          <Stat label="Already there" value={formatCount(job.already_there)} />
          <Stat label="To review" value={formatCount(job.failed_tracks)} />
          <Stat label="Playlists" value={job.total_playlists ? formatCount(job.total_playlists) : '—'} />
        </dl>
      </div>
    </section>
  )
}
