import { act, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { endpoints, enterDemo, exitDemo, getStoredToken, httpError, networkError, resetApiMock, serve, setMode, setStoredAuth } from '../api'
import App from '../App'
import { navigate } from '../lib/router'
import { makeJob, renderWithProviders } from './utils'

vi.mock('../api')

const renderApp = (props) => renderWithProviders(<App {...props} />, { appData: false })
const pageTitle = (name) => screen.findByRole('heading', { level: 1, name })

describe('App, self-hosted', () => {
  beforeEach(() => {
    resetApiMock()
  })

  it('opens straight on the overview, with no sign-in and no demo banner', async () => {
    renderApp()

    expect(await pageTitle('Overview')).toBeInTheDocument()
    expect(screen.getByText('Self-hosted')).toBeInTheDocument()
    expect(screen.queryByText('Demo mode')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
  })

  it.each([
    ['/sync', 'Sync'],
    ['/review', 'Review'],
    ['/schedules', 'Schedules'],
    ['/settings', 'Settings'],
    ['/nowhere', 'Page not found'],
  ])('shows the right screen for %s', async (path, title) => {
    renderApp()
    await pageTitle('Overview')

    act(() => navigate(path))

    expect(await pageTitle(title)).toBeInTheDocument()
  })

  it('marks the current screen in both the sidebar and the phone tab bar', async () => {
    window.history.replaceState({}, '', '/#/schedules')
    renderApp()
    await pageTitle('Schedules')

    const current = screen.getAllByRole('link', { current: 'page' })
    expect(current).toHaveLength(2)
    for (const link of current) expect(link).toHaveAttribute('href', '#/schedules')
  })

  it('opens a review queue from its link', async () => {
    serve({ jobs: [makeJob({ id: 'nightly', failed_tracks: 0 })] })
    window.history.replaceState({}, '', '/#/review/nightly')
    renderApp()

    expect(await screen.findByText('All caught up')).toBeInTheDocument()
    expect(endpoints.sync.getReview).toHaveBeenCalledWith('nightly')
  })

  it('counts the tracks waiting for review in the navigation', async () => {
    serve({ jobs: [makeJob({ failed_tracks: 4 }), makeJob({ failed_tracks: 1 }), makeJob()] })
    renderApp()

    const sidebar = within(screen.getAllByRole('navigation', { name: 'Main' })[0])
    expect(await sidebar.findByRole('link', { name: /^Review\s?, 5 tracks to review$/ })).toBeInTheDocument()
  })

  it.each([
    ['spotify_success', 'Spotify connected'],
    ['spotify_failed', 'Spotify was not connected'],
    ['spotify_setup', 'Add your Spotify app first'],
  ])('says how the trip to Spotify went (%s)', async (auth, message) => {
    renderApp({ redirect: { signedIn: false, auth } })
    expect(await screen.findByText(message)).toBeInTheDocument()
  })

  it('says when the server cannot be reached, and where it looked', async () => {
    endpoints.auth.status.mockRejectedValue(networkError())
    endpoints.jobs.getByUser.mockRejectedValue(networkError())
    renderApp()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent("Can't reach the MuSync server")
    expect(alert).toHaveTextContent('Tried http://musync.test.')
  })

  it('moves focus to the content from the skip link', async () => {
    const { user } = renderApp()
    await pageTitle('Overview')

    await user.click(screen.getByRole('link', { name: 'Skip to content' }))
    expect(screen.getByRole('main')).toHaveFocus()
  })

  it('asks for sign-in when the server turns out to require it', async () => {
    endpoints.auth.status.mockRejectedValue(httpError(401, 'Authentication token is missing'))
    endpoints.jobs.getByUser.mockRejectedValue(httpError(401, 'Authentication token is missing'))
    renderApp()

    expect(await screen.findByRole('heading', { name: 'Sign in to MuSync' })).toBeInTheDocument()
    expect(screen.queryByText(/session expired/)).not.toBeInTheDocument()
    // A self-hosted build has no landing page to go back to.
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
  })
})

describe('App, hosted', () => {
  beforeEach(() => {
    resetApiMock()
    setMode({ hosted: true })
  })

  it('greets a signed-out visitor with the landing page and leads to sign-in and back', async () => {
    const { user } = renderApp()
    expect(screen.getByRole('heading', { level: 1, name: 'One set of playlists. Two music services.' })).toBeInTheDocument()
    expect(endpoints.auth.status).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: 'Get started' }))
    expect(screen.getByRole('heading', { name: 'Sign in to MuSync' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByRole('button', { name: 'Get started' })).toBeInTheDocument()
  })

  it('lets a visitor try the demo without an account', async () => {
    const { user } = renderApp()
    await user.click(screen.getByRole('button', { name: 'Try the demo' }))
    expect(enterDemo).toHaveBeenCalledTimes(1)
  })

  it('signs in and lands in the app', async () => {
    endpoints.auth.login.mockResolvedValue({ data: { token: 'jwt-1', user_id: 'user-42', username: 'neo' } })
    const { user } = renderApp()

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await user.type(screen.getByLabelText('Username'), 'neo')
    await user.type(screen.getByLabelText('Password'), 'hunter22')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await pageTitle('Overview')).toBeInTheDocument()
    expect(screen.getByText('neo')).toBeInTheDocument()
  })

  it('logs out back to the landing page and forgets the session', async () => {
    setStoredAuth('jwt-1', 'user-42', 'neo')
    window.history.replaceState({}, '', '/#/settings')
    const { user } = renderApp()
    await pageTitle('Settings')

    await user.click(screen.getAllByRole('button', { name: 'Log out' })[0])

    expect(await screen.findByRole('button', { name: 'Get started' })).toBeInTheDocument()
    expect(getStoredToken()).toBeNull()
    expect(window.location.hash).toBe('#/')
  })

  it('sends an expired session back to sign-in with an explanation, then lets the user back in', async () => {
    setStoredAuth('jwt-old', 'user-42', 'neo')
    endpoints.auth.status.mockRejectedValue(httpError(401, 'Token has expired'))
    endpoints.jobs.getByUser.mockRejectedValue(httpError(401, 'Token has expired'))
    const { user } = renderApp()

    expect(await screen.findByText('Your session expired. Sign in again to continue.')).toBeInTheDocument()
    expect(getStoredToken()).toBeNull()

    serve()
    endpoints.auth.login.mockResolvedValue({ data: { token: 'jwt-new', user_id: 'user-42', username: 'neo' } })
    await user.type(screen.getByLabelText('Username'), 'neo')
    await user.type(screen.getByLabelText('Password'), 'hunter22')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await pageTitle('Overview')).toBeInTheDocument()
    expect(getStoredToken()).toBe('jwt-new')
  })
})

describe('App, demo', () => {
  beforeEach(() => {
    resetApiMock()
  })

  it('opens a showcase deployment on the landing page until the visitor steps in', async () => {
    setMode({ demoLocked: true })
    const { user } = renderApp()

    expect(screen.queryByRole('button', { name: 'Get started' })).not.toBeInTheDocument()
    const open = screen.getAllByRole('button', { name: 'Open the demo' })
    expect(open).toHaveLength(2)
    await user.click(open[1])
    expect(enterDemo).toHaveBeenCalledTimes(1)
    expect(endpoints.auth.status).not.toHaveBeenCalled()
  })

  it('labels the demo for as long as it is open and offers the way out', async () => {
    setMode({ demoLocked: true, demoEntered: true })
    const { user } = renderApp()

    expect(await pageTitle('Overview')).toBeInTheDocument()
    expect(screen.getByText('Demo mode')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Exit demo' }))
    expect(exitDemo).toHaveBeenCalledTimes(1)
  })

  it('does not ask a demo visitor to sign in, even in a hosted build', async () => {
    setMode({ hosted: true, demoEntered: true })
    renderApp()

    expect(await pageTitle('Overview')).toBeInTheDocument()
    await waitFor(() => expect(endpoints.auth.status).toHaveBeenCalled())
  })
})
