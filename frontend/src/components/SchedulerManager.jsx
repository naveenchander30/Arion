import { useCallback, useState } from 'react'
import { CalendarClock, Pencil, Plus, Trash2, TriangleAlert } from 'lucide-react'
import { endpoints, errorMessage } from '../api'
import { useAppData } from '../lib/appData'
import { cn } from '../lib/cn'
import { otherService, SCHEDULE_PRESETS, serviceName } from '../lib/constants'
import { humanizeInterval, timeAgo, timeUntil } from '../lib/format'
import { useNow } from '../lib/useNow'
import { usePolling } from '../lib/usePolling'
import { Direction } from './brand'
import { Page } from './layout'
import Button from './ui/Button'
import Dialog, { ConfirmDialog } from './ui/Dialog'
import { Callout, Card, EmptyState, Field, Input, Segmented, Select, Skeleton, Switch } from './ui/primitives'
import { useToast } from './ui/Toast'

const DEFAULT_INTERVAL = 1440

const DIRECTION_OPTIONS = [
  { value: 'spotify', label: 'Spotify → YouTube Music' },
  { value: 'ytmusic', label: 'YouTube Music → Spotify' },
]

const FREQUENCY_OPTIONS = SCHEDULE_PRESETS.map((preset) => ({ value: preset.minutes, label: preset.short }))

function NewScheduleDialog({ open, onClose, onCreated, connections }) {
  const [name, setName] = useState('')
  const [source, setSource] = useState('spotify')
  const [interval, setIntervalMinutes] = useState(DEFAULT_INTERVAL)
  const [nameError, setNameError] = useState(null)
  const [submitError, setSubmitError] = useState(null)
  const [saving, setSaving] = useState(false)

  const target = otherService(source)
  // `connections` is null until the status has loaded; say nothing until then.
  const missing = connections ? [source, target].filter((service) => !connections[service]) : []

  const submit = async (event) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setNameError('Give the schedule a name.')
      return
    }
    setSaving(true)
    setSubmitError(null)
    try {
      await endpoints.scheduler.create({
        name: trimmed,
        source_service: source,
        target_service: target,
        interval_minutes: interval,
      })
      onCreated(trimmed)
    } catch (error) {
      setSubmitError(errorMessage(error, 'Could not create the schedule.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="New schedule"
      description="MuSync runs this sync in the background at the pace you choose."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="new-schedule" loading={saving}>
            Create schedule
          </Button>
        </>
      }
    >
      <form id="new-schedule" onSubmit={submit} noValidate className="space-y-5">
        <Field label="Name" error={nameError}>
          {(fieldProps) => (
            <Input
              {...fieldProps}
              data-autofocus
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                if (nameError) setNameError(null)
              }}
              placeholder="Nightly mirror"
              maxLength={80}
              autoComplete="off"
            />
          )}
        </Field>

        <div>
          <p className="mb-1.5 text-[13px] font-medium text-fg">Direction</p>
          <Segmented label="Direction" value={source} onChange={setSource} options={DIRECTION_OPTIONS} className="w-full [&>button]:flex-1 [&>button]:justify-center" />
        </div>

        <div>
          <p className="mb-1.5 text-[13px] font-medium text-fg">How often</p>
          <Segmented
            label="How often"
            value={interval}
            onChange={setIntervalMinutes}
            options={FREQUENCY_OPTIONS}
            className="w-full [&>button]:flex-1 [&>button]:justify-center"
          />
          <p className="mt-1.5 text-[13px] text-fg-subtle">{humanizeInterval(interval)}, starting from when you create it.</p>
        </div>

        {missing.length > 0 && (
          <Callout tone="warning" icon={TriangleAlert}>
            {missing.map((service) => serviceName(service)).join(' and ')} {missing.length === 1 ? 'is' : 'are'} not connected.
            This schedule will fail until you connect {missing.length === 1 ? 'it' : 'them'}.
          </Callout>
        )}

        {submitError && (
          <Callout tone="danger" icon={TriangleAlert}>
            {submitError}
          </Callout>
        )}
      </form>
    </Dialog>
  )
}

function RenameDialog({ schedule, onClose, onRename }) {
  const [name, setName] = useState(schedule.name)
  const [error, setError] = useState(null)

  const submit = (event) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) setError('Give the schedule a name.')
    else if (trimmed === schedule.name) onClose()
    else onRename(trimmed)
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title="Rename schedule"
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="rename-schedule">
            Rename
          </Button>
        </>
      }
    >
      <form id="rename-schedule" onSubmit={submit} noValidate>
        <Field label="Name" error={error}>
          {(fieldProps) => (
            <Input
              {...fieldProps}
              data-autofocus
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                setError(null)
              }}
              maxLength={80}
              autoComplete="off"
            />
          )}
        </Field>
      </form>
    </Dialog>
  )
}

function ScheduleRow({ schedule, now, busy, onToggle, onInterval, onRename, onDelete }) {
  const known = SCHEDULE_PRESETS.some((preset) => preset.minutes === schedule.interval_minutes)

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-4">
      <Switch checked={schedule.enabled} onChange={onToggle} disabled={busy} label={`${schedule.name} schedule`} />

      <div className="min-w-0 flex-1 basis-56">
        <p className={cn('truncate text-sm font-medium', schedule.enabled ? 'text-fg' : 'text-fg-muted')}>{schedule.name}</p>
        <Direction source={schedule.source_service} target={schedule.target_service} className="mt-1 text-[13px] text-fg-muted" />
      </div>

      <div className="min-w-[132px] text-[13px] sm:text-right">
        <p className="text-fg-muted">{schedule.enabled ? `Next run ${timeUntil(schedule.next_run, now)}` : 'Paused'}</p>
        <p className="mt-0.5 text-fg-subtle">{schedule.last_run ? `Last ran ${timeAgo(schedule.last_run, now)}` : 'Has not run yet'}</p>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <Select
          size="sm"
          value={schedule.interval_minutes}
          onChange={(event) => onInterval(Number(event.target.value))}
          disabled={busy}
          aria-label={`How often ${schedule.name} runs`}
          className="w-[148px]"
        >
          {!known && <option value={schedule.interval_minutes}>{humanizeInterval(schedule.interval_minutes)}</option>}
          {SCHEDULE_PRESETS.map((preset) => (
            <option key={preset.minutes} value={preset.minutes}>
              {humanizeInterval(preset.minutes)}
            </option>
          ))}
        </Select>
        <Button variant="ghost" size="icon" onClick={onRename} disabled={busy} aria-label={`Rename ${schedule.name}`} title="Rename">
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </Button>
        <Button variant="ghost" size="icon" onClick={onDelete} disabled={busy} aria-label={`Delete ${schedule.name}`} title="Delete">
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </Button>
      </div>
    </li>
  )
}

/** Recurring syncs: create, pause, change the pace, delete. */
export default function SchedulerManager() {
  const { connections, connectionsLoaded } = useAppData()
  const toast = useToast()
  const now = useNow(30_000)

  const [schedules, setSchedules] = useState([])
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const [creating, setCreating] = useState(false)
  const [formKey, setFormKey] = useState(0)
  const [busyId, setBusyId] = useState(null)
  const [renaming, setRenaming] = useState(null)
  const [deleting, setDeleting] = useState(null)
  const [deleteBusy, setDeleteBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      const { data } = await endpoints.scheduler.getByUser()
      setSchedules(Array.isArray(data) ? data : [])
      setLoadError(null)
    } catch (error) {
      setLoadError(errorMessage(error, 'Could not load your schedules.'))
    } finally {
      setLoaded(true)
    }
  }, [])

  usePolling(load, 60_000)

  const openCreate = () => {
    setFormKey((key) => key + 1) // a fresh, empty form every time
    setCreating(true)
  }

  const update = async (schedule, change, successMessage) => {
    setBusyId(schedule.id)
    const previous = schedules
    setSchedules((current) => current.map((item) => (item.id === schedule.id ? { ...item, ...change } : item)))
    try {
      await endpoints.scheduler.update(schedule.id, change)
      await load()
      toast.success(successMessage)
    } catch (error) {
      setSchedules(previous)
      toast.error('Could not update the schedule', errorMessage(error))
    } finally {
      setBusyId(null)
    }
  }

  const confirmDelete = async () => {
    if (!deleting) return
    setDeleteBusy(true)
    try {
      await endpoints.scheduler.delete(deleting.id)
      setSchedules((current) => current.filter((item) => item.id !== deleting.id))
      toast.success(`Deleted “${deleting.name}”`)
      setDeleting(null)
    } catch (error) {
      toast.error('Could not delete the schedule', errorMessage(error))
    } finally {
      setDeleteBusy(false)
    }
  }

  return (
    <Page
      title="Schedules"
      description="Run a sync on a timer, so new tracks carry over without you."
      width="max-w-[880px]"
      actions={
        schedules.length > 0 && (
          <Button variant="primary" onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New schedule
          </Button>
        )
      }
    >
      {loadError && (
        <Callout
          tone="danger"
          icon={TriangleAlert}
          title="Could not load your schedules"
          className="mb-5"
          action={
            <Button variant="secondary" size="sm" onClick={load}>
              Try again
            </Button>
          }
        >
          {loadError}
        </Callout>
      )}

      {!loaded ? (
        <Card className="divide-y divide-line" aria-busy="true">
          {[0, 1].map((key) => (
            <div key={key} className="flex items-center gap-4 px-5 py-5">
              <Skeleton className="h-5 w-9 rounded-full" />
              <Skeleton className="h-4 w-48" />
              <Skeleton className="ml-auto h-4 w-28" />
            </div>
          ))}
        </Card>
      ) : schedules.length === 0 ? (
        !loadError && (
          <Card>
            <EmptyState
              icon={CalendarClock}
              title="No schedules yet"
              description="Choose a direction and how often. MuSync takes it from there."
              action={
                <Button variant="primary" onClick={openCreate}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  New schedule
                </Button>
              }
            />
          </Card>
        )
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-line">
            {schedules.map((schedule) => (
              <ScheduleRow
                key={schedule.id}
                schedule={schedule}
                now={now}
                busy={busyId === schedule.id}
                onToggle={(enabled) => update(schedule, { enabled }, enabled ? `Resumed “${schedule.name}”` : `Paused “${schedule.name}”`)}
                onInterval={(minutes) =>
                  update(schedule, { interval_minutes: minutes }, `“${schedule.name}” now runs ${humanizeInterval(minutes).toLowerCase()}`)
                }
                onRename={() => setRenaming(schedule)}
                onDelete={() => setDeleting(schedule)}
              />
            ))}
          </ul>
        </Card>
      )}

      <NewScheduleDialog
        key={formKey}
        open={creating}
        onClose={() => setCreating(false)}
        connections={connectionsLoaded ? connections : null}
        onCreated={async (name) => {
          setCreating(false)
          await load()
          toast.success(`Created “${name}”`)
        }}
      />

      {renaming && (
        <RenameDialog
          schedule={renaming}
          onClose={() => setRenaming(null)}
          onRename={(name) => {
            setRenaming(null)
            update(renaming, { name }, `Renamed to “${name}”`)
          }}
        />
      )}

      <ConfirmDialog
        open={Boolean(deleting)}
        onCancel={() => setDeleting(null)}
        onConfirm={confirmDelete}
        busy={deleteBusy}
        title={deleting ? `Delete “${deleting.name}”?` : 'Delete schedule?'}
        description="It stops running. Syncs it already ran stay in your history."
        confirmLabel="Delete schedule"
      />
    </Page>
  )
}
