import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import Sidebar from '../components/Sidebar'
import { renderWithProviders } from './utils'

const CONNECTED = { spotify: true, ytmusic: true }

function renderSidebar(props = {}) {
  return renderWithProviders(<Sidebar currentPage="overview" connections={CONNECTED} onConnect={vi.fn()} {...props} />, { appData: false })
}

describe('Sidebar', () => {
  it('links to every screen and marks the current one', () => {
    renderSidebar({ currentPage: 'schedules' })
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
    renderSidebar({ reviewCount: 7 })
    const link = screen.getByRole('link', { name: /^Review\s?, 7 tracks to review$/ })
    expect(link).toHaveTextContent('7')
  })

  it('says "track" for one and caps a large count', () => {
    const { unmount } = renderSidebar({ reviewCount: 1 })
    expect(screen.getByRole('link', { name: /^Review\s?, 1 track to review$/ })).toBeInTheDocument()
    unmount()

    renderSidebar({ reviewCount: 250 })
    expect(screen.getByRole('link', { name: /250 tracks to review/ })).toHaveTextContent('99+')
  })

  it('shows no badge when nothing is waiting', () => {
    renderSidebar({ reviewCount: 0 })
    expect(screen.getByRole('link', { name: 'Review' })).toBeInTheDocument()
  })

  it('offers to connect a service that is not connected', async () => {
    const onConnect = vi.fn()
    const { user } = renderSidebar({ connections: { spotify: true, ytmusic: false }, onConnect })

    expect(screen.getByText('Connected')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    expect(onConnect).toHaveBeenCalledWith('ytmusic')
  })

  it('claims nothing about connections until they have loaded', () => {
    renderSidebar({ connections: { spotify: false, ytmusic: false }, connectionsLoaded: false })
    expect(screen.queryByText('Connected')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Connect' })).not.toBeInTheDocument()
  })

  it('shows the signed-in user and logs out', async () => {
    const onLogout = vi.fn()
    const { user } = renderSidebar({ username: 'jane.doe', showLogout: true, onLogout })

    expect(screen.getByText('jane.doe')).toBeInTheDocument()
    expect(screen.getByText('JD')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Log out' }))
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('has no account controls when self-hosted', () => {
    renderSidebar()
    expect(screen.getByText('Self-hosted')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
  })

  it('switches between the dark and light themes and remembers the choice', async () => {
    const { user } = renderSidebar()
    expect(document.documentElement).toHaveClass('dark')

    await user.click(screen.getByRole('button', { name: 'Switch to light theme' }))
    expect(document.documentElement).not.toHaveClass('dark')
    expect(localStorage.getItem('musync_theme')).toBe('light')

    await user.click(screen.getByRole('button', { name: 'Switch to dark theme' }))
    expect(document.documentElement).toHaveClass('dark')
    expect(localStorage.getItem('musync_theme')).toBe('dark')
  })
})
