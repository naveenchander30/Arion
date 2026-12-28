import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import LandingPage from '../components/LandingPage'
import { renderWithProviders } from './utils'

const REPO = 'https://github.com/naveenchander30/MuSync'

function renderLanding(props = {}) {
  const onGetStarted = vi.fn()
  const onTryDemo = vi.fn()
  const view = renderWithProviders(<LandingPage onGetStarted={onGetStarted} onTryDemo={onTryDemo} {...props} />, { appData: false })
  return { ...view, onGetStarted, onTryDemo }
}

describe('Landing page', () => {
  it('leads a hosted visitor to sign-up, with the demo as the second option', async () => {
    const { user, onGetStarted, onTryDemo } = renderLanding({ mode: 'hosted' })

    await user.click(screen.getByRole('button', { name: 'Get started' }))
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(onGetStarted).toHaveBeenCalledTimes(2)

    await user.click(screen.getByRole('button', { name: 'Try the demo' }))
    expect(onTryDemo).toHaveBeenCalledTimes(1)
  })

  it('leads a showcase visitor to the demo and the source, with no sign-up it cannot honour', async () => {
    const { user, onGetStarted, onTryDemo } = renderLanding({ mode: 'demo' })

    for (const button of screen.getAllByRole('button', { name: 'Open the demo' })) await user.click(button)
    expect(onTryDemo).toHaveBeenCalledTimes(2)
    expect(onGetStarted).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Get started|Sign in/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View the source' })).toHaveAttribute('href', REPO)
  })

  it('explains the matching rules with the numbers the matcher really uses', () => {
    renderLanding()

    expect(screen.getByRole('img', { name: 'Share of the score: Title 50%, Artist 30%, Album 10%, Length 10%.' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Below 90%, it waits for you' })).toBeInTheDocument()
    expect(screen.getByText(/the score drops 40 points/)).toBeInTheDocument()
    expect(screen.getByText(/Matching art adds 15 points. Clearly different art takes 20 away./)).toBeInTheDocument()
  })

  it('answers the first questions, including what it will not do', () => {
    renderLanding()
    const faq = within(document.getElementById('faq'))

    expect(faq.getAllByRole('group')).toHaveLength(6)
    expect(faq.getByText('Will it remove or reorder anything?')).toBeInTheDocument()
    expect(faq.getByText(/Liked songs, saved albums and podcasts are left alone/)).toBeInTheDocument()
  })

  it('points self-hosters at the setup guide and says it is unaffiliated', () => {
    renderLanding()

    expect(screen.getByRole('link', { name: 'Read the setup guide' })).toHaveAttribute('href', `${REPO}/blob/main/SETUP.md`)
    expect(screen.getByText(/Not affiliated with Spotify or YouTube/)).toBeInTheDocument()
  })

  it('keeps the animated preview out of the way of screen readers', () => {
    const { container } = renderLanding()
    const preview = container.querySelector('[aria-hidden="true"] section[aria-label="Sync in progress"]')
    expect(preview).not.toBeNull()
  })
})
