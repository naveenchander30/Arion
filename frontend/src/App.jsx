import { useState, useEffect } from 'react'
import { endpoints, getStoredToken, setStoredAuth, IS_HOSTED } from './api'
import Dashboard from './components/Dashboard'
import Sidebar from './components/Sidebar'
import SyncPanel from './components/SyncPanel'
import SchedulerManager from './components/SchedulerManager'
import LandingPage from './components/LandingPage'
import LoginPanel from './components/LoginPanel'

function App() {
  const [currentPage, setCurrentPage] = useState('dashboard')
  const [showLanding, setShowLanding] = useState(IS_HOSTED)
  const [authStatus, setAuthStatus] = useState({
    spotify: false,
    ytmusic: false,
  })
  const [needsLogin, setNeedsLogin] = useState(false)
  const [token, setToken] = useState(getStoredToken())


  const checkAuth = async () => {
    try {
      const response = await endpoints.auth.status()
      const status = response.data
      setAuthStatus(status)
      setNeedsLogin(false)
      if (status.spotify || status.ytmusic) {
        setShowLanding(false)
      }
    } catch (error) {
      console.error('Failed to check auth status:', error)
      if (error.response?.status === 401) {
        setNeedsLogin(true)
      }
    }
  }

  useEffect(() => {
    checkAuth()
    const interval = setInterval(checkAuth, 5000)
    return () => clearInterval(interval)
  }, [token])

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const urlToken = params.get('token')
    const urlUserId = params.get('user_id')
    
    if (urlToken && urlUserId) {
      setStoredAuth(urlToken, urlUserId)
      setToken(urlToken)
      window.history.replaceState({}, document.title, '/')
      checkAuth()
    } else {
      const authSuccess = params.get('auth')
      if (authSuccess) {
        window.history.replaceState({}, document.title, '/')
        checkAuth()
      }
    }
  }, [])

  const handleLogout = () => {
    setStoredAuth(null, null)
    setToken(null)
    setNeedsLogin(true)
    setAuthStatus({ spotify: false, ytmusic: false })
    setShowLanding(true)
  }

  if (needsLogin) {
    return <LoginPanel onAuthSuccess={(t) => {
      setToken(t)
      setNeedsLogin(false)
      checkAuth()
    }} />
  }

  if (showLanding) {
    return <LandingPage onGetStarted={() => setShowLanding(false)} />
  }

  return (
    <div className="flex h-screen bg-black">
      <Sidebar
        currentPage={currentPage}
        onNavigate={setCurrentPage}
        authStatus={authStatus}
        showLogout={!!token}
        onLogout={handleLogout}
      />
      <div className="flex-1 overflow-auto">
        {currentPage === 'dashboard' && <Dashboard />}
        {currentPage === 'sync' && <SyncPanel authStatus={authStatus} />}
        {currentPage === 'scheduler' && <SchedulerManager />}
      </div>
    </div>
  )
}

export default App
