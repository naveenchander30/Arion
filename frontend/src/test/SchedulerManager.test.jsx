import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { endpoints, httpError, resetApiMock, serve } from '../api'
import SchedulerManager from '../components/SchedulerManager'
import { apiTime, DAY, HOUR, NOW, renderWithProviders } from './utils'

vi.mock('../api')

const nightly = {
  id: 's1',
  name: 'Nightly mirror',
  source_service: 'spotify',
  target_service: 'ytmusic',
  interval_minutes: 1440,
  enabled: true,
  last_run: apiTime(6 * HOUR),
  next_run: apiTime(-18 * HOUR),
}

const discoveries = {
  id: 's2',
  name: 'Discoveries',
  source_service: 'ytmusic',
  target_service: 'spotify',
  interval_minutes: 45,
  enabled: false,
  last_run: null,
  next_run: null,
}

describe('Schedules', () => {
  beforeEach(() => {
    resetApiMock()
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(NOW)
  })

  it('invites a first schedule when there are none', async () => {
    renderWithProviders(<SchedulerManager />)
    expect(await screen.findByText('No schedules yet')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'New schedule' })).toHaveLength(1)
  })

  it('lists each schedule with its direction, pace and next run', async () => {
    serve({ schedules: [nightly, discoveries] })
    renderWithProviders(<SchedulerManager />)

    const rows = await screen.findAllByRole('listitem')
    expect(rows).toHaveLength(2)

    expect(rows[0]).toHaveTextContent('Nightly mirror')
    expect(rows[0]).toHaveTextContent('Spotify to YouTube Music')
    expect(rows[0]).toHaveTextContent('Next run in 18h')
    expect(rows[0]).toHaveTextContent('Last ran 6h ago')
    expect(within(rows[0]).getByRole('switch', { name: 'Nightly mirror schedule' })).toBeChecked()
    expect(within(rows[0]).getByRole('combobox', { name: 'How often Nightly mirror runs' })).toHaveValue('1440')

    expect(rows[1]).toHaveTextContent('YouTube Music to Spotify')
    expect(rows[1]).toHaveTextContent('Paused')
    expect(rows[1]).toHaveTextContent('Has not run yet')
    expect(within(rows[1]).getByRole('switch', { name: 'Discoveries schedule' })).not.toBeChecked()
    // A pace that is not one of the presets is kept, not silently changed.
    expect(within(rows[1]).getByRole('option', { name: 'Every 45 minutes' }).selected).toBe(true)
  })

  it('creates a schedule from the dialog', async () => {
    serve({ schedules: [nightly] })
    endpoints.scheduler.create.mockImplementation(async (data) => {
      serve({ schedules: [nightly, { id: 's9', ...data, enabled: true, last_run: null, next_run: apiTime(-7 * DAY) }] })
      return { data: { job_id: 's9' } }
    })
    const { user } = renderWithProviders(<SchedulerManager />)

    await user.click(await screen.findByRole('button', { name: 'New schedule' }))
    const dialog = screen.getByRole('dialog', { name: 'New schedule' })
    expect(within(dialog).getByLabelText('Name')).toHaveFocus()

    // A name is required.
    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }))
    expect(within(dialog).getByText('Give the schedule a name.')).toBeInTheDocument()
    expect(endpoints.scheduler.create).not.toHaveBeenCalled()

    await user.type(within(dialog).getByLabelText('Name'), '  Weekly catch-up ')
    await user.click(within(dialog).getByRole('radio', { name: 'YouTube Music → Spotify' }))
    await user.click(within(dialog).getByRole('radio', { name: 'Weekly' }))
    expect(within(dialog).getByText('Every week, starting from when you create it.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(endpoints.scheduler.create).toHaveBeenCalledWith({
      name: 'Weekly catch-up',
      source_service: 'ytmusic',
      target_service: 'spotify',
      interval_minutes: 10080,
    })
    expect(await screen.findByText('Created “Weekly catch-up”')).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
  })

  it('opens an empty form every time', async () => {
    const { user } = renderWithProviders(<SchedulerManager />)

    await user.click(await screen.findByRole('button', { name: 'New schedule' }))
    await user.type(screen.getByLabelText('Name'), 'Half-typed')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await user.click(screen.getByRole('button', { name: 'New schedule' }))
    expect(screen.getByLabelText('Name')).toHaveValue('')
  })

  it('closes on Escape and hands focus back to the button that opened it', async () => {
    const { user } = renderWithProviders(<SchedulerManager />)
    const open = await screen.findByRole('button', { name: 'New schedule' })

    await user.click(open)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(open).toHaveFocus()
  })

  it('warns that a schedule cannot run while a service is disconnected', async () => {
    serve({ connections: { spotify: true, ytmusic: false } })
    const { user } = renderWithProviders(<SchedulerManager />)

    await user.click(await screen.findByRole('button', { name: 'New schedule' }))
    expect(await screen.findByText(/YouTube Music is not connected/)).toBeInTheDocument()
    expect(screen.queryByText(/Spotify and YouTube Music are not connected/)).not.toBeInTheDocument()
  })

  it('keeps the dialog open and shows why when the server refuses', async () => {
    endpoints.scheduler.create.mockRejectedValue(httpError(400, 'Missing required fields'))
    const { user } = renderWithProviders(<SchedulerManager />)

    await user.click(await screen.findByRole('button', { name: 'New schedule' }))
    const dialog = screen.getByRole('dialog')
    await user.type(within(dialog).getByLabelText('Name'), 'Nightly')
    await user.click(within(dialog).getByRole('button', { name: 'Create schedule' }))

    expect(await within(dialog).findByText('Missing required fields')).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Nightly')
  })

  it('pauses a schedule', async () => {
    serve({ schedules: [nightly] })
    endpoints.scheduler.update.mockImplementation(async (id, change) => {
      serve({ schedules: [{ ...nightly, ...change, next_run: null }] })
      return { data: {} }
    })
    const { user } = renderWithProviders(<SchedulerManager />)

    await user.click(await screen.findByRole('switch', { name: 'Nightly mirror schedule' }))

    expect(endpoints.scheduler.update).toHaveBeenCalledWith('s1', { enabled: false })
    expect(await screen.findByText('Paused “Nightly mirror”')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Nightly mirror schedule' })).not.toBeChecked()
    expect(screen.getByText('Paused')).toBeInTheDocument()
  })

  it('puts the switch back when pausing fails', async () => {
    serve({ schedules: [nightly] })
    endpoints.scheduler.update.mockRejectedValue(httpError(500, 'Scheduler is down'))
    const { user } = renderWithProviders(<SchedulerManager />)

    await user.click(await screen.findByRole('switch', { name: 'Nightly mirror schedule' }))

    expect(await screen.findByText('Could not update the schedule')).toBeInTheDocument()
    expect(screen.getByText('Scheduler is down')).toBeInTheDocument()
    expect(screen.getByRole('switch', { name: 'Nightly mirror schedule' })).toBeChecked()
    expect(screen.getByText('Next run in 18h')).toBeInTheDocument()
  })

  it('changes how often a schedule runs', async () => {
    serve({ schedules: [nightly] })
    endpoints.scheduler.update.mockImplementation(async (id, change) => {
      serve({ schedules: [{ ...nightly, ...change, next_run: apiTime(-6 * HOUR) }] })
      return { data: {} }
    })
    const { user } = renderWithProviders(<SchedulerManager />)

    await user.selectOptions(await screen.findByRole('combobox', { name: 'How often Nightly mirror runs' }), 'Every 6 hours')

    expect(endpoints.scheduler.update).toHaveBeenCalledWith('s1', { interval_minutes: 360 })
    expect(await screen.findByText('“Nightly mirror” now runs every 6 hours')).toBeInTheDocument()
    expect(screen.getByText('Next run in 6h')).toBeInTheDocument()
  })

  it('renames a schedule', async () => {
    serve({ schedules: [nightly] })
    const { user } = renderWithProviders(<SchedulerManager />)
    await user.click(await screen.findByRole('button', { name: 'Rename Nightly mirror' }))

    const dialog = screen.getByRole('dialog', { name: 'Rename schedule' })
    const input = within(dialog).getByLabelText('Name')
    expect(input).toHaveValue('Nightly mirror')
    await user.clear(input)
    await user.click(within(dialog).getByRole('button', { name: 'Rename' }))
    expect(within(dialog).getByText('Give the schedule a name.')).toBeInTheDocument()

    await user.type(input, 'Every night')
    await user.click(within(dialog).getByRole('button', { name: 'Rename' }))
    expect(endpoints.scheduler.update).toHaveBeenCalledWith('s1', { name: 'Every night' })
    expect(await screen.findByText('Renamed to “Every night”')).toBeInTheDocument()
  })

  it('asks before deleting, and deletes only on confirmation', async () => {
    serve({ schedules: [nightly] })
    const { user } = renderWithProviders(<SchedulerManager />)

    await user.click(await screen.findByRole('button', { name: 'Delete Nightly mirror' }))
    let dialog = screen.getByRole('dialog', { name: 'Delete “Nightly mirror”?' })
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(endpoints.scheduler.delete).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Delete Nightly mirror' }))
    dialog = screen.getByRole('dialog', { name: 'Delete “Nightly mirror”?' })
    await user.click(within(dialog).getByRole('button', { name: 'Delete schedule' }))

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(endpoints.scheduler.delete).toHaveBeenCalledWith('s1')
    expect(screen.queryByText('Nightly mirror')).not.toBeInTheDocument()
    expect(screen.getByText('Deleted “Nightly mirror”')).toBeInTheDocument()
    expect(screen.getByText('No schedules yet')).toBeInTheDocument()
  })

  it('keeps the schedule when deleting fails', async () => {
    serve({ schedules: [nightly] })
    endpoints.scheduler.delete.mockRejectedValue(httpError(500, 'Scheduler is down'))
    const { user } = renderWithProviders(<SchedulerManager />)

    await user.click(await screen.findByRole('button', { name: 'Delete Nightly mirror' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete schedule' }))

    expect(await screen.findByText('Could not delete the schedule')).toBeInTheDocument()
    expect(screen.getByText('Nightly mirror')).toBeInTheDocument()
  })

  it('says so when schedules cannot be loaded, and retries', async () => {
    serve({ schedules: [nightly] })
    endpoints.scheduler.getByUser.mockRejectedValueOnce(httpError(500, 'Database unavailable'))
    const { user } = renderWithProviders(<SchedulerManager />)

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Could not load your schedules')
    expect(alert).toHaveTextContent('Database unavailable')
    expect(screen.queryByText('No schedules yet')).not.toBeInTheDocument()

    await user.click(within(alert).getByRole('button', { name: 'Try again' }))
    expect(await screen.findByText('Nightly mirror')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})
