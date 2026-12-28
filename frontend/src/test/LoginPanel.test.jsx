import { screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { endpoints, getStoredToken, getStoredUserId, getStoredUsername, httpError, loginWithProvider, resetApiMock } from '../api'
import LoginPanel from '../components/LoginPanel'
import { renderWithProviders } from './utils'

vi.mock('../api')

function renderLogin(props = {}) {
  const onAuthSuccess = vi.fn()
  const view = renderWithProviders(<LoginPanel onAuthSuccess={onAuthSuccess} {...props} />, { appData: false })
  return { ...view, onAuthSuccess }
}

describe('Sign in', () => {
  beforeEach(() => {
    resetApiMock()
    endpoints.auth.providers.mockResolvedValue({ data: { google: true, github: true } })
  })

  it('asks for both fields before contacting the server', async () => {
    const { user, onAuthSuccess } = renderLogin()

    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(screen.getByText('Enter your username.')).toBeInTheDocument()
    expect(screen.getByText('Enter your password.')).toBeInTheDocument()
    expect(screen.getByLabelText('Username')).toHaveAttribute('aria-invalid', 'true')
    expect(endpoints.auth.login).not.toHaveBeenCalled()
    expect(onAuthSuccess).not.toHaveBeenCalled()
  })

  it('signs in and remembers the session', async () => {
    endpoints.auth.login.mockResolvedValue({ data: { token: 'jwt-1', user_id: 'user-42', username: 'neo' } })
    const { user, onAuthSuccess } = renderLogin()

    await user.type(screen.getByLabelText('Username'), ' neo ')
    await user.type(screen.getByLabelText('Password'), 'hunter22')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(onAuthSuccess).toHaveBeenCalledWith('jwt-1', 'user-42', 'neo'))
    expect(endpoints.auth.login).toHaveBeenCalledWith({ username: 'neo', password: 'hunter22' })
    expect(endpoints.auth.register).not.toHaveBeenCalled()
    expect(getStoredToken()).toBe('jwt-1')
    expect(getStoredUserId()).toBe('user-42')
    expect(getStoredUsername()).toBe('neo')
  })

  it('submits with the Enter key', async () => {
    endpoints.auth.login.mockResolvedValue({ data: { token: 'jwt-1', user_id: 'user-42', username: 'neo' } })
    const { user, onAuthSuccess } = renderLogin()

    await user.type(screen.getByLabelText('Username'), 'neo')
    await user.type(screen.getByLabelText('Password'), 'hunter22{Enter}')

    await waitFor(() => expect(onAuthSuccess).toHaveBeenCalled())
  })

  it("shows the server's reason when sign-in is refused", async () => {
    endpoints.auth.login.mockRejectedValue(httpError(401, 'Invalid username or password'))
    const { user, onAuthSuccess } = renderLogin()

    await user.type(screen.getByLabelText('Username'), 'neo')
    await user.type(screen.getByLabelText('Password'), 'wrong-one')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid username or password')
    expect(onAuthSuccess).not.toHaveBeenCalled()
    expect(getStoredToken()).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  it('creates an account, insisting on a password of eight characters', async () => {
    endpoints.auth.register.mockResolvedValue({ data: { token: 'jwt-2', user_id: 'user-43', username: 'trinity' } })
    const { user, onAuthSuccess } = renderLogin()

    await user.click(screen.getByRole('button', { name: 'Create an account' }))
    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument()
    expect(screen.getByText('At least 8 characters.')).toBeInTheDocument()

    await user.type(screen.getByLabelText('Username'), 'trinity')
    await user.type(screen.getByLabelText('Password'), 'short')
    await user.click(screen.getByRole('button', { name: 'Create account' }))
    expect(screen.getByText('Use at least 8 characters.')).toBeInTheDocument()
    expect(endpoints.auth.register).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('Password'), 'er-and-longer')
    await user.click(screen.getByRole('button', { name: 'Create account' }))

    await waitFor(() => expect(onAuthSuccess).toHaveBeenCalledWith('jwt-2', 'user-43', 'trinity'))
    expect(endpoints.auth.register).toHaveBeenCalledWith({ username: 'trinity', password: 'shorter-and-longer' })
    expect(endpoints.auth.login).not.toHaveBeenCalled()
  })

  it('clears earlier errors when switching between sign-in and sign-up', async () => {
    const { user } = renderLogin()
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByText('Enter your username.')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Create an account' }))
    expect(screen.queryByText('Enter your username.')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(screen.getByRole('heading', { name: 'Sign in to Arion' })).toBeInTheDocument()
  })

  it.each([
    ['Continue with Google', 'google'],
    ['Continue with GitHub', 'github'],
  ])('%s hands over to the provider', async (label, provider) => {
    const { user } = renderLogin()
    await user.click(await screen.findByRole('button', { name: label }))

    expect(loginWithProvider).toHaveBeenCalledWith(provider)
    // The page is about to leave; nothing else should be clickable.
    expect(screen.getByRole('button', { name: label })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled()
  })

  it('offers only the providers the server has keys for', async () => {
    endpoints.auth.providers.mockResolvedValue({ data: { google: false, github: true } })
    renderLogin()
    expect(await screen.findByRole('button', { name: 'Continue with GitHub' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Continue with Google' })).not.toBeInTheDocument()
  })

  it('still signs in with a password when the providers cannot be read', async () => {
    endpoints.auth.providers.mockRejectedValue(httpError(500, null))
    renderLogin()
    await waitFor(() => expect(endpoints.auth.providers).toHaveBeenCalled())
    expect(screen.queryByRole('separator')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled()
  })

  it('shows a notice such as an expired session, and a way back when there is one', async () => {
    const onBack = vi.fn()
    const { user, unmount } = renderLogin({ notice: 'Your session expired. Sign in again to continue.', onBack })

    expect(screen.getByText('Your session expired. Sign in again to continue.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Back' }))
    expect(onBack).toHaveBeenCalledTimes(1)
    unmount()

    renderLogin()
    expect(screen.queryByRole('button', { name: 'Back' })).not.toBeInTheDocument()
  })
})
