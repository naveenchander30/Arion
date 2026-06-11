import { useState } from 'react'
import { endpoints, setStoredAuth } from '../api'
import Logo from './Logo'

export default function LoginPanel({ onAuthSuccess }) {
  const [isLogin, setIsLogin] = useState(true)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!username || !password) {
      setError('All fields are required')
      return
    }
    setError('')
    setLoading(true)

    try {
      let res
      if (isLogin) {
        res = await endpoints.auth.login({ username, password })
      } else {
        res = await endpoints.auth.register({ username, password })
      }

      const { token, user_id, username: loggedInUser } = res.data
      setStoredAuth(token, user_id)
      onAuthSuccess(token, user_id, loggedInUser)
    } catch (err) {
      setError(err.response?.data?.error || 'Authentication failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-black flex flex-col justify-center items-center px-unit-4">
      <div className="w-full max-w-sm border border-outline-variant p-unit-8 bg-black">
        <div className="flex justify-center mb-unit-8">
          <Logo />
        </div>

        <h2 className="text-sm font-medium mb-unit-6 text-center">
          {isLogin ? 'Log in to your account' : 'Create a new account'}
        </h2>

        {error && (
          <div className="border border-error/20 bg-error/5 text-error text-xs p-unit-3 mb-unit-4 font-mono">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-unit-4">
          <div>
            <div className="text-label-sm text-on-surface-variant uppercase mb-unit-1">Username</div>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full bg-transparent text-white py-unit-2 border-b border-outline-variant focus:border-white outline-none text-sm"
              placeholder="Enter username"
              disabled={loading}
            />
          </div>

          <div>
            <div className="text-label-sm text-on-surface-variant uppercase mb-unit-1">Password</div>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full bg-transparent text-white py-unit-2 border-b border-outline-variant focus:border-white outline-none text-sm"
              placeholder="Enter password"
              disabled={loading}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-unit-2 bg-white text-on-primary text-sm font-medium hover:bg-white/90 transition-colors disabled:opacity-50"
          >
            {loading ? 'Processing...' : isLogin ? 'Log In' : 'Create Account'}
          </button>
        </form>

        <div className="relative my-unit-6 flex items-center justify-center">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-outline-variant"></div>
          </div>
          <span className="relative bg-black px-unit-3 text-[10px] tracking-wider text-on-surface-variant uppercase font-mono">
            or continue with
          </span>
        </div>

        <div className="flex gap-unit-3 mt-unit-4">
          <button
            type="button"
            onClick={() => window.location.href = endpoints.auth.googleLogin()}
            className="flex-1 flex items-center justify-center py-unit-2 border border-outline-variant text-xs font-medium text-white hover:bg-white/5 transition-colors"
          >
            <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24" fill="currentColor">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.53 6-4.53z"/>
            </svg>
            Google
          </button>
          <button
            type="button"
            onClick={() => window.location.href = endpoints.auth.githubLogin()}
            className="flex-1 flex items-center justify-center py-unit-2 border border-outline-variant text-xs font-medium text-white hover:bg-white/5 transition-colors"
          >
            <svg className="w-4 h-4 mr-2" viewBox="0 0 24 24" fill="currentColor">
              <path fillRule="evenodd" clipRule="evenodd" d="M12 2C6.477 2 2 6.477 2 12c0 4.42 2.865 8.166 6.839 9.489.5.092.682-.217.682-.482 0-.237-.008-.866-.013-1.7-2.782.603-3.369-1.34-3.369-1.34-.454-1.156-1.11-1.462-1.11-1.462-.908-.62.069-.608.069-.608 1.003.07 1.531 1.03 1.531 1.03.892 1.529 2.341 1.087 2.91.831.092-.646.35-1.086.636-1.336-2.22-.253-4.555-1.11-4.555-4.943 0-1.091.39-1.984 1.029-2.683-.103-.253-.446-1.27.098-2.647 0 0 .84-.269 2.75 1.025A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.294 2.747-1.025 2.747-1.025.546 1.377.203 2.394.1 2.647.64.699 1.028 1.592 1.028 2.683 0 3.842-2.339 4.687-4.566 4.935.359.309.678.919.678 1.852 0 1.336-.012 2.415-.012 2.743 0 .267.18.577.688.479C19.138 20.162 22 16.418 22 12c0-5.523-4.477-10-10-10z" />
            </svg>
            GitHub
          </button>
        </div>

        <div className="mt-unit-6 text-center">
          <button
            type="button"
            onClick={() => {
              setIsLogin(!isLogin)
              setError('')
              setUsername('')
              setPassword('')
            }}
            className="text-xs text-on-surface-variant hover:text-white transition-colors"
          >
            {isLogin ? "Don't have an account? Sign Up" : 'Already have an account? Log In'}
          </button>
        </div>
      </div>
    </div>
  )
}
