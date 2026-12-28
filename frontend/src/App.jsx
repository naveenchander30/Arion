import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Compass, ServerOff } from 'lucide-react'
import {
  API_BASE,
  DEMO_ENTERED,
  DEMO_LOCKED,
  IS_DEMO,
  IS_HOSTED,
  enterDemo,
  getStoredToken,
  getStoredUsername,
  setStoredAuth,
} from './api'
import Dashboard from './components/Dashboard'
import LandingPage from './components/LandingPage'
import LoginPanel from './components/LoginPanel'
import MismatchReview from './components/MismatchReview'
import SchedulerManager from './components/SchedulerManager'
import Settings from './components/Settings'
import Sidebar from './components/Sidebar'
import SyncPanel from './components/SyncPanel'
import { DemoBanner, MobileNav, MobileTopBar, Page } from './components/layout'
import Button from './components/ui/Button'
import { Callout, EmptyState } from './components/ui/primitives'
import { useToast } from './components/ui/Toast'
import { AppDataProvider, useAppData, waitingForReview } from './lib/appData'
import { hrefFor, navigate, useRoute } from './lib/router'
import { ConnectProvider, useConnect } from './lib/useConnect'

const NO_REDIRECT = { signedIn: false, auth: null }

function NotFound() {
  return (
    <Page title="Page not found">
      <EmptyState
        icon={Compass}
        title="There is nothing at this address"
        description="The link may be out of date."
        action={
          <Button variant="primary" href={hrefFor('/')}>
            Back to overview
          </Button>
        }
      />
    </Page>
  )
}

/** The signed-in app: navigation, the current screen and app-wide notices. */
function Shell({ authResult, username, canLogOut, onLogout }) {
  const route = useRoute()
  const toast = useToast()
  const { connections, connectionsLoaded, jobs, unreachable } = useAppData()
  const { connect } = useConnect()
  const mainRef = useRef(null)
  const announced = useRef(false)

  // Say how the trip to Spotify and back went.
  useEffect(() => {
    if (!authResult || announced.current) return
    announced.current = true
    if (authResult === 'spotify_success') toast.success('Spotify connected')
    else if (authResult === 'spotify_setup') toast.error('Add your Spotify app first', 'Spotify needs a client ID and secret. Enter them on this page.')
    else toast.error('Spotify was not connected', 'Access was declined, or the client ID and secret are not right. Check them in Settings.')
  }, [authResult, toast])

  // A new screen starts at the top.
  useEffect(() => {
    mainRef.current?.scrollTo?.(0, 0)
  }, [route.path])

  const reviewCount = useMemo(() => jobs.reduce((total, job) => total + waitingForReview(job), 0), [jobs])

  let screen
  if (route.name === 'overview') screen = <Dashboard />
  else if (route.name === 'sync') screen = <SyncPanel />
  else if (route.name === 'review') screen = <MismatchReview key={route.params.jobId || 'index'} jobId={route.params.jobId} />
  else if (route.name === 'schedules') screen = <SchedulerManager />
  else if (route.name === 'settings') screen = <Settings username={username} canLogOut={canLogOut} onLogout={onLogout} />
  else screen = <NotFound />

  return (
    <div className="flex h-dvh flex-col bg-canvas text-fg">
      <a
        href="#main"
        onClick={(event) => {
          event.preventDefault()
          mainRef.current?.focus()
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-lg focus:bg-inverse focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-inverse-fg"
      >
        Skip to content
      </a>
      {IS_DEMO && <DemoBanner />}
      <div className="flex min-h-0 flex-1">
        <Sidebar
          currentPage={route.name}
          connections={connections}
          connectionsLoaded={connectionsLoaded}
          reviewCount={reviewCount}
          onConnect={connect}
          username={username}
          showLogout={canLogOut}
          onLogout={onLogout}
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <MobileTopBar />
          <main ref={mainRef} id="main" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto outline-none">
            {unreachable && (
              <div className="mx-auto w-full max-w-[1080px] px-4 pt-6 sm:px-6 md:px-10">
                <Callout tone="danger" icon={ServerOff} title="Can't reach the MuSync server">
                  Tried {API_BASE || window.location.origin}. Retrying automatically; check that the backend is running.
                </Callout>
              </div>
            )}
            {screen}
          </main>
        </div>
      </div>
      <MobileNav currentPage={route.name} reviewCount={reviewCount} />
    </div>
  )
}

export default function App({ redirect = NO_REDIRECT }) {
  const [token, setToken] = useState(getStoredToken)
  // Signed-out visitors start on the landing page and move to the sign-in form.
  const [entry, setEntry] = useState('landing')
  const [sessionExpired, setSessionExpired] = useState(false)
  // A server in hosted mode answers 401 even if this build was not flagged as hosted.
  const [authRequired, setAuthRequired] = useState(false)

  const signedIn = Boolean(token)

  const handleSignedIn = useCallback(() => {
    setToken(getStoredToken())
    setSessionExpired(false)
    setAuthRequired(false)
  }, [])

  const handleLogout = useCallback(() => {
    setStoredAuth(null, null, null)
    setToken(null)
    setEntry('landing')
    navigate('/')
  }, [])

  const handleUnauthorized = useCallback(() => {
    // Several requests can come back 401 at once. Only the first still finds the
    // token, so later calls must not withdraw the "session expired" notice.
    if (getStoredToken()) setSessionExpired(true)
    setStoredAuth(null, null, null)
    setToken(null)
    setAuthRequired(true)
    setEntry('login')
  }, [])

  // A demo deployment opens on the landing page until the visitor steps in.
  if (DEMO_LOCKED && !DEMO_ENTERED) {
    return <LandingPage mode="demo" onTryDemo={enterDemo} />
  }

  if (!IS_DEMO && !signedIn && (IS_HOSTED || authRequired)) {
    // Only a hosted build has a landing page to go back to.
    if (entry === 'login' || !IS_HOSTED) {
      return (
        <LoginPanel
          onAuthSuccess={handleSignedIn}
          onBack={IS_HOSTED ? () => setEntry('landing') : undefined}
          notice={sessionExpired ? 'Your session expired. Sign in again to continue.' : null}
        />
      )
    }
    return <LandingPage mode="hosted" onGetStarted={() => setEntry('login')} onTryDemo={enterDemo} />
  }

  return (
    <AppDataProvider onUnauthorized={handleUnauthorized}>
      <ConnectProvider>
        <Shell
          authResult={redirect.auth}
          username={getStoredUsername()}
          canLogOut={signedIn && !IS_DEMO}
          onLogout={handleLogout}
        />
      </ConnectProvider>
    </AppDataProvider>
  )
}
