import { screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import LandingPage from '../components/LandingPage'
import { renderWithProviders } from './utils'

const REPO = 'https://github.com/naveenchander30/arion'

function renderLanding(props = {}) {
  const onGetStarted = vi.fn()
  const onTryDemo = vi.fn()
  const view = renderWithProviders(<LandingPage onGetStarted={onGetStarted} onTryDemo={onTryDemo} {...props} />, { appData: false })
  return { ...view, onGetStarted, onTryDemo }
}

describe('Landing page', () => {
  it('leads a hosted visitor to sign-up, with the demo as the second option', async () => {
    const { user, onGetStarted, onTryDemo } = renderLanding({ mode: 'hosted' })

    for (const button of screen.getAllByRole('button', { name: 'Get started' })) await user.click(button)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(onGetStarted).toHaveBeenCalledTimes(3)

    await user.click(screen.getByRole('button', { name: 'Try the demo' }))
    expect(onTryDemo).toHaveBeenCalledTimes(1)
  })

  it('leads a showcase visitor to the demo and the source, with no sign-up it cannot honour', async () => {
    const { user, onGetStarted, onTryDemo } = renderLanding({ mode: 'demo' })

    for (const button of screen.getAllByRole('button', { name: 'Open the demo' })) await user.click(button)
    expect(onTryDemo).toHaveBeenCalledTimes(3)
    expect(onGetStarted).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Get started|Sign in/ })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View the source' })).toHaveAttribute('href', REPO)
  })

  it('explains the matching rules with the numbers the matcher really uses', () => {
    renderLanding()

    expect(screen.getByRole('img', { name: 'Share of the score: Title 50%, Artist 35%, Length 15%.' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Below 86%, it waits for you' })).toBeInTheDocument()
    expect(screen.getByText(/the score cannot pass 60%/)).toBeInTheDocument()
    expect(screen.getByText(/From 78% up to 86%, the two covers are compared/)).toBeInTheDocument()
  })

  it('lets a visitor weigh the sample results, none of which reaches the bar', async () => {
    const { user } = renderLanding()
    const results = within(screen.getByRole('radiogroup', { name: 'Search results' }))
    expect(results.getByRole('radio', { name: /Paper Planets \(Live\)/ })).toBeChecked()
    expect(screen.getByText('84%')).toBeInTheDocument()

    await user.click(results.getByRole('radio', { name: /Acoustic Cover/ }))
    expect(screen.getByText('52%')).toBeInTheDocument()
    expect(screen.getByText(/Different version: acoustic, cover\. Different artist\./)).toHaveTextContent('Not added. Arion asks you.')
  })

  it('answers the first questions, including what it will not do', () => {
    renderLanding()
    const faq = within(document.getElementById('faq'))

    expect(faq.getAllByRole('group')).toHaveLength(8)
    expect(faq.getByText('Will it remove or reorder anything?')).toBeInTheDocument()
    expect(faq.getByText(/Spotify’s Liked Songs, saved albums and podcasts are left alone/)).toBeInTheDocument()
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
