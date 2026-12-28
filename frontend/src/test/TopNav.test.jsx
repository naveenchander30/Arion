import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import TopNav from '../components/TopNav'
import { renderWithProviders } from './utils'

const CONNECTED = { spotify: true, ytmusic: true }

function renderTopNav(props = {}) {
  return renderWithProviders(<TopNav currentPage="overview" connections={CONNECTED} onConnect={vi.fn()} {...props} />, { appData: false })
}

describe('TopNav', () => {
  it('links to every screen and marks the current one', () => {
    renderTopNav({ currentPage: 'schedules' })
    const nav = screen.getByRole('navigation', { name: 'Main' })

    const expected = [
      ['Overview', '#/'],
      ['Sync', '#/sync'],
      ['Review', '#/review'],
      ['Schedules', '#/schedules'],
      ['Settings', '#/settings'],
    ]
    for (const [label, href] of expected) {
      expect(within(nav).getByRole('link', { name: label })).toHaveAttribute('href', href)
    }
    expect(within(nav).getByRole('link', { name: 'Schedules' })).toHaveAttribute('aria-current', 'page')
    expect(within(nav).getByRole('link', { name: 'Overview' })).not.toHaveAttribute('aria-current')
  })

  it('shows how many tracks are waiting for review, in words for screen readers', () => {
    renderTopNav({ reviewCount: 7 })
    const link = screen.getByRole('link', { name: /^Review\s?, 7 tracks to review$/ })
    expect(link).toHaveTextContent('7')
  })

  it('says "track" for one and caps a large count', () => {
    const { unmount } = renderTopNav({ reviewCount: 1 })
    expect(screen.getByRole('link', { name: /^Review\s?, 1 track to review$/ })).toBeInTheDocument()
    unmount()

    renderTopNav({ reviewCount: 250 })
    expect(screen.getByRole('link', { name: /250 tracks to review/ })).toHaveTextContent('99+')
  })

  it('shows no badge when nothing is waiting', () => {
    renderTopNav({ reviewCount: 0 })
    expect(screen.getByRole('link', { name: 'Review' })).toBeInTheDocument()
  })

  it('offers to connect a service that is not connected', async () => {
    const onConnect = vi.fn()
    const { user } = renderTopNav({ connections: { spotify: true, ytmusic: false }, onConnect })

    expect(screen.getByText('Connected')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    expect(onConnect).toHaveBeenCalledWith('ytmusic')
  })

  it('claims nothing about connections until they have loaded', () => {
    renderTopNav({ connections: { spotify: false, ytmusic: false }, connectionsLoaded: false })
    expect(screen.queryByText('Connected')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Connect' })).not.toBeInTheDocument()
  })

  it('shows the signed-in user and logs out', async () => {
    const onLogout = vi.fn()
    const { user } = renderTopNav({ username: 'jane.doe', showLogout: true, onLogout })

    expect(screen.getByText('jane.doe')).toBeInTheDocument()
    expect(screen.getByText('JD')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('has no account controls when self-hosted', () => {
    renderTopNav()
    expect(screen.getByText('Self-hosted')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
  })

  it('switches between the dark and light themes and remembers the choice', async () => {
    const { user } = renderTopNav()
    expect(document.documentElement).toHaveClass('dark')

    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }))
    expect(document.documentElement).not.toHaveClass('dark')
    expect(localStorage.getItem('arion_theme')).toBe('light')

    await user.click(screen.getByRole('button', { name: 'Switch to dark theme' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(localStorage.getItem('arion_theme')).toBe('dark')
  })
})
