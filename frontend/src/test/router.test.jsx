import { act, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { currentPath, hrefFor, Link, matchRoute, navigate, useRoute } from '../lib/router'

describe('matchRoute', () => {
  it.each([
    ['/', 'overview'],
    ['/sync', 'sync'],
    ['/review', 'review'],
    ['/schedules', 'schedules'],
    ['/settings', 'settings'],
  ])('%s is the %s screen', (path, name) => {
    expect(matchRoute(path)).toEqual({ name, params: {}, path })
  })

  it('reads the job id out of a review link', () => {
    expect(matchRoute('/review/8f14e45f-ceea').params).toEqual({ jobId: '8f14e45f-ceea' })
    expect(matchRoute('/review/a%20b').params).toEqual({ jobId: 'a b' })
  })

  it('keeps a broken escape as typed instead of throwing', () => {
    expect(matchRoute('/review/%E0%A4%A').params).toEqual({ jobId: '%E0%A4%A' })
  })

  it('does not match unknown or over-long paths', () => {
    for (const path of ['/nope', '/review/a/b', '/sync/', '/Settings']) {
      expect(matchRoute(path).name).toBe('not-found')
    }
  })
})

describe('currentPath', () => {
  it.each([
    ['', '/'],
    ['#/', '/'],
    ['#/sync', '/sync'],
    ['#/review/job-1?from=mail', '/review/job-1'],
    ['#matching', '/'],
  ])('hash "%s" is path %s', (hash, path) => {
    window.history.replaceState({}, '', `/${hash}`)
    expect(currentPath()).toBe(path)
  })
})

describe('useRoute', () => {
  function Where() {
    const route = useRoute()
    return <p>screen: {route.name}</p>
  }

  it('follows the address bar', async () => {
    render(<Where />)
    expect(screen.getByText('screen: overview')).toBeInTheDocument()

    act(() => navigate('/schedules'))
    expect(await screen.findByText('screen: schedules')).toBeInTheDocument()

    act(() => navigate('/somewhere-else'))
    expect(await screen.findByText('screen: not-found')).toBeInTheDocument()
  })
})

describe('Link', () => {
  it('is a plain anchor to the hash route, so middle-click and copy-link work', () => {
    render(
      <Link to="/review/job-1" className="row">
        Open
      </Link>,
    )
    const link = screen.getByRole('link', { name: 'Open' })
    expect(link).toHaveAttribute('href', '#/review/job-1')
    expect(link).toHaveClass('row')
    expect(hrefFor('/sync')).toBe('#/sync')
  })
})
