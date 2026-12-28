import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { connectSpotify, endpoints, httpError, resetApiMock, serve, setMode } from '../api'
import Settings from '../components/Settings'
import { renderWithProviders } from './utils'

vi.mock('../api')

const OWN_APP = { spotify_client_id: 'abc123', has_spotify_client_secret: true }

describe('Settings', () => {
  beforeEach(() => {
    resetApiMock()
  })

  describe('connections', () => {
    it('shows each service and connects or reconnects it', async () => {
      serve({ connections: { spotify: true, ytmusic: false } })
      const { user } = renderWithProviders(<Settings />)

      await user.click(await screen.findByRole('button', { name: 'Reconnect Spotify' }))
      expect(connectSpotify).toHaveBeenCalledTimes(1)

      await user.click(screen.getByRole('button', { name: 'Connect YouTube Music' }))
      expect(screen.getByRole('dialog', { name: 'Connect YouTube Music' })).toBeInTheDocument()
    })

    it('connects YouTube Music with pasted headers', async () => {
      serve({ connections: { spotify: true, ytmusic: false } })
      endpoints.connections.connectYtmusic
        .mockRejectedValueOnce(httpError(400, 'There is no cookie in what you pasted.'))
        .mockImplementationOnce(async () => {
          serve({ accounts: { spotify: null, ytmusic: 'Neo' } })
          return { data: { connected: true, account_name: 'Neo' } }
        })
      const { user } = renderWithProviders(<Settings />)
      await user.click(await screen.findByRole('button', { name: 'Connect YouTube Music' }))
      const dialog = within(screen.getByRole('dialog', { name: 'Connect YouTube Music' }))
      expect(dialog.getByText(/full access to your Google account/)).toBeInTheDocument()

      await user.click(dialog.getByRole('button', { name: 'Connect' }))
      expect(dialog.getByRole('alert')).toHaveTextContent('Paste the request headers first.')
      expect(endpoints.connections.connectYtmusic).not.toHaveBeenCalled()

      await user.type(dialog.getByLabelText('Request headers'), 'cookie: x')
      await user.click(dialog.getByRole('button', { name: 'Connect' }))
      expect(await dialog.findByText('There is no cookie in what you pasted.')).toBeInTheDocument()

      await user.click(dialog.getByRole('button', { name: 'Connect' }))
      expect(await screen.findByText('Connected as Neo')).toBeInTheDocument()
      expect(endpoints.connections.connectYtmusic).toHaveBeenLastCalledWith('cookie: x')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })

    it('does not ask for a Google session on a server that refuses them', async () => {
      serve({ connections: { spotify: true, ytmusic: false }, ytmusicAllowed: false })
      const { user } = renderWithProviders(<Settings />)
      await user.click(await screen.findByRole('button', { name: 'Connect YouTube Music' }))

      expect(screen.getByRole('dialog')).toHaveTextContent('This server does not accept YouTube Music sign-ins')
      expect(screen.queryByLabelText('Request headers')).not.toBeInTheDocument()
    })

    it('disconnects only after confirmation', async () => {
      serve({ accounts: { spotify: 'neo', ytmusic: null } })
      endpoints.connections.disconnect.mockImplementation(async () => {
        serve({ connections: { spotify: false, ytmusic: true } })
        return { data: { connected: false } }
      })
      const { user } = renderWithProviders(<Settings />)
      expect(await screen.findByText('Connected as neo')).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Disconnect Spotify' }))
      expect(endpoints.connections.disconnect).not.toHaveBeenCalled()
      await user.click(within(screen.getByRole('dialog', { name: 'Disconnect Spotify?' })).getByRole('button', { name: 'Disconnect' }))

      expect(endpoints.connections.disconnect).toHaveBeenCalledWith('spotify')
      expect(await screen.findByRole('button', { name: 'Connect Spotify' })).toBeInTheDocument()
    })
  })

  describe('Spotify app', () => {
    it('shows the redirect address to register and copies it', async () => {
      const { user } = renderWithProviders(<Settings />)

      expect(await screen.findByText('http://musync.test/auth/spotify/callback')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Copy redirect uri' }))

      expect(await screen.findByRole('button', { name: 'Copy redirect uri' })).toHaveTextContent('Copied')
      expect(await navigator.clipboard.readText()).toBe('http://musync.test/auth/spotify/callback')
    })

    it('needs both the client ID and the secret, because the server clears both if one is missing', async () => {
      const { user } = renderWithProviders(<Settings />)
      expect(await screen.findByText("Using the server's default Spotify app.")).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: 'Save' }))
      expect(screen.getByText('Enter the client ID.')).toBeInTheDocument()
      expect(screen.getByText('Enter the client secret.')).toBeInTheDocument()

      await user.type(screen.getByLabelText('Client ID'), 'abc123')
      await user.click(screen.getByRole('button', { name: 'Save' }))
      expect(screen.queryByText('Enter the client ID.')).not.toBeInTheDocument()
      expect(screen.getByText('Enter the client secret.')).toBeInTheDocument()
      expect(endpoints.settings.saveSpotify).not.toHaveBeenCalled()
    })

    it('saves the keys and never shows the secret again', async () => {
      endpoints.settings.saveSpotify.mockImplementation(async (data) => {
        serve({ spotifyKeys: { spotify_client_id: data.spotify_client_id, has_spotify_client_secret: true } })
        return { data: { message: 'Spotify credentials updated successfully' } }
      })
      const { user } = renderWithProviders(<Settings />)

      await user.type(await screen.findByLabelText('Client ID'), ' abc123 ')
      await user.type(screen.getByLabelText('Client secret'), 's3cret ')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      expect(await screen.findByText('Spotify app saved')).toBeInTheDocument()
      expect(endpoints.settings.saveSpotify).toHaveBeenCalledWith({ spotify_client_id: 'abc123', spotify_client_secret: 's3cret' })
      expect(screen.getByText('Using your own Spotify app.')).toBeInTheDocument()
      expect(screen.getByLabelText('Client ID')).toHaveValue('abc123')
      expect(screen.getByLabelText('Client secret')).toHaveValue('')
      expect(screen.getByLabelText('Client secret')).toHaveAttribute('type', 'password')
    })

    it('asks for the secret again before changing saved keys', async () => {
      serve({ spotifyKeys: OWN_APP })
      const { user } = renderWithProviders(<Settings />)
      expect(await screen.findByText('Using your own Spotify app.')).toBeInTheDocument()
      expect(screen.getByLabelText('Client ID')).toHaveValue('abc123')

      await user.click(screen.getByRole('button', { name: 'Save' }))
      expect(screen.getByText('Enter the secret again to save changes.')).toBeInTheDocument()
      expect(endpoints.settings.saveSpotify).not.toHaveBeenCalled()
    })

    it('removes the keys only after confirmation', async () => {
      serve({ spotifyKeys: OWN_APP })
      endpoints.settings.saveSpotify.mockImplementation(async () => {
        serve()
        return { data: {} }
      })
      const { user } = renderWithProviders(<Settings />)

      await user.click(await screen.findByRole('button', { name: 'Remove' }))
      let dialog = screen.getByRole('dialog', { name: 'Remove your Spotify app?' })
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
      expect(endpoints.settings.saveSpotify).not.toHaveBeenCalled()

      await user.click(screen.getByRole('button', { name: 'Remove' }))
      dialog = screen.getByRole('dialog', { name: 'Remove your Spotify app?' })
      await user.click(within(dialog).getByRole('button', { name: 'Remove' }))

      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(endpoints.settings.saveSpotify).toHaveBeenCalledWith({ spotify_client_id: '', spotify_client_secret: '' })
      expect(screen.getByText('Spotify app removed')).toBeInTheDocument()
      expect(screen.getByText("Using the server's default Spotify app.")).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument()
    })

    it('reports a failed save without losing what was typed', async () => {
      endpoints.settings.saveSpotify.mockRejectedValue(httpError(500, 'Vault is sealed'))
      const { user } = renderWithProviders(<Settings />)

      await user.type(await screen.findByLabelText('Client ID'), 'abc123')
      await user.type(screen.getByLabelText('Client secret'), 's3cret')
      await user.click(screen.getByRole('button', { name: 'Save' }))

      expect(await screen.findByText('Could not save your Spotify app')).toBeInTheDocument()
      expect(screen.getByText('Vault is sealed')).toBeInTheDocument()
      expect(screen.getByLabelText('Client ID')).toHaveValue('abc123')
      expect(screen.getByLabelText('Client secret')).toHaveValue('s3cret')
    })

    it('offers a retry when the saved settings cannot be loaded', async () => {
      endpoints.settings.getSpotify.mockRejectedValueOnce(httpError(500, 'Database unavailable'))
      const { user } = renderWithProviders(<Settings />)

      const alert = await screen.findByRole('alert')
      expect(alert).toHaveTextContent('Could not load your Spotify app settings')
      expect(alert).toHaveTextContent('Database unavailable')

      await user.click(within(alert).getByRole('button', { name: 'Try again' }))
      expect(await screen.findByLabelText('Client ID')).toBeInTheDocument()
    })
  })

  describe('appearance', () => {
    it('switches theme and remembers the choice', async () => {
      const { user } = renderWithProviders(<Settings />)
      const theme = screen.getByRole('radiogroup', { name: 'Theme' })
      expect(within(theme).getByRole('radio', { name: 'Dark' })).toBeChecked()
      expect(document.documentElement).toHaveClass('dark')

      await user.click(within(theme).getByRole('radio', { name: 'Light' }))
      expect(document.documentElement).not.toHaveClass('dark')
      expect(localStorage.getItem('musync_theme')).toBe('light')

      await user.click(within(theme).getByRole('radio', { name: 'System' }))
      expect(within(theme).getByRole('radio', { name: 'System' })).toBeChecked()
      expect(localStorage.getItem('musync_theme')).toBe('system')
    })

    it('follows the device when set to System', async () => {
      const listeners = new Set()
      const media = {
        matches: true,
        addEventListener: (_, listener) => listeners.add(listener),
        removeEventListener: (_, listener) => listeners.delete(listener),
      }
      vi.stubGlobal('matchMedia', () => media)
      localStorage.setItem('musync_theme', 'system')

      renderWithProviders(<Settings />)
      expect(document.documentElement).toHaveClass('dark')

      media.matches = false
      listeners.forEach((listener) => listener())
      await waitFor(() => expect(document.documentElement).not.toHaveClass('dark'))
    })
  })

  describe('account and about', () => {
    it('shows who is signed in and logs out', async () => {
      const onLogout = vi.fn()
      const { user } = renderWithProviders(<Settings username="neo" canLogOut onLogout={onLogout} />)

      expect(screen.getByText('neo')).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: 'Log out' }))
      expect(onLogout).toHaveBeenCalledTimes(1)
    })

    it('explains that a self-hosted install has no account', () => {
      renderWithProviders(<Settings />)
      expect(screen.getByText('Self-hosted, single user. There is no account to sign in to.')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
    })

    it('names the version, the server it talks to and the licence', () => {
      renderWithProviders(<Settings />)
      expect(screen.getByText('2.0.0')).toBeInTheDocument()
      expect(screen.getByText('http://musync.test')).toBeInTheDocument()
      expect(screen.getByText('GPL-3.0')).toBeInTheDocument()
      expect(screen.getByRole('link', { name: 'GitHub' })).toHaveAttribute('href', 'https://github.com/naveenchander30/MuSync')
    })

    it('says plainly that the demo saves nothing', () => {
      setMode({ demoEntered: true })
      renderWithProviders(<Settings username="neo" canLogOut />)
      expect(screen.getByText('You are exploring the demo. Nothing here is saved to a server.')).toBeInTheDocument()
      expect(screen.getByText('Simulated in your browser')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Log out' })).not.toBeInTheDocument()
    })
  })
})
