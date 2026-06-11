import { useState, useEffect } from 'react'
import { endpoints, API_BASE } from '../api'

export default function SpotifyCredentialsModal({ isOpen, onClose, onAuthorize }) {
  const [clientId, setClientId] = useState('')
  const [clientSecret, setClientSecret] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showGuide, setShowGuide] = useState(false)
  const [existingCredentials, setExistingCredentials] = useState(null)

  useEffect(() => {
    if (isOpen) {
      loadSettings()
    }
  }, [isOpen])

  const loadSettings = async () => {
    try {
      const res = await endpoints.settings.getSpotify()
      if (res.data.spotify_client_id) {
        setClientId(res.data.spotify_client_id)
        setExistingCredentials(res.data)
      } else {
        setExistingCredentials(null)
      }
    } catch (err) {
      console.error('Failed to load Spotify credentials settings:', err)
    }
  }

  const handleSave = async (e) => {
    e?.preventDefault()
    setError('')
    setLoading(true)
    try {
      await endpoints.settings.saveSpotify({
        spotify_client_id: clientId.trim(),
        spotify_client_secret: clientSecret.trim(),
      })
      onAuthorize()
      onClose()
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save credentials')
    } finally {
      setLoading(false)
    }
  }

  const handleClear = async () => {
    if (!window.confirm('Are you sure you want to revert to the shared default client?')) return
    setError('')
    setLoading(true)
    try {
      await endpoints.settings.saveSpotify({
        spotify_client_id: '',
        spotify_client_secret: '',
      })
      setClientId('')
      setClientSecret('')
      setExistingCredentials(null)
      loadSettings()
    } catch (err) {
      setError('Failed to clear credentials')
    } finally {
      setLoading(false)
    }
  }

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-unit-4 bg-black/85 backdrop-blur-sm">
      <div className="w-full max-w-lg bg-surface border border-outline-variant flex flex-col max-h-[90vh] overflow-y-auto font-sans text-white p-unit-6 shadow-2xl">
        
        {/* Header */}
        <div className="flex justify-between items-start border-b border-outline-variant pb-unit-4 mb-unit-4">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">
              Spotify Connection Settings
            </h2>
            <p className="text-xs text-on-surface-variant mt-unit-1">
              Enable free, unlimited syncing by setting up your connection method.
            </p>
          </div>
          <button 
            onClick={onClose} 
            className="text-on-surface-variant hover:text-white transition-colors text-xs font-mono"
          >
            ✕
          </button>
        </div>

        {/* Error banner */}
        {error && (
          <div className="border border-error/20 bg-error/5 text-error text-xs p-unit-3 mb-unit-4 font-mono">
            {error}
          </div>
        )}

        {/* Value Proposition & Comparison Card */}
        <div className="border border-white/10 bg-white/[0.02] p-unit-4 mb-unit-5 text-xs">
          <div className="font-bold text-white mb-unit-2 flex items-center gap-unit-2">
            <span className="w-2 h-2 bg-success rounded-full" />
            Why use custom Spotify developer keys?
          </div>
          <p className="text-on-surface-variant leading-relaxed">
            Commercial transfer tools (like <strong>TuneMyMusic</strong> or <strong>Soundiiz</strong>) charge up to <strong>$4.50/month</strong> or limit free accounts to only <strong>500 songs</strong>. 
          </p>
          <p className="text-on-surface-variant leading-relaxed mt-unit-2">
            MuSync is <strong>100% free</strong> and supports automatic background syncing, but Spotify restricts our default shared server app to a maximum of 25 whitelisted testers. By creating your own free Spotify developer keys, you get <strong>unlimited transfers forever</strong> with total privacy.
          </p>
        </div>

        {/* Mode selection form */}
        <form onSubmit={handleSave} className="space-y-unit-4">
          <div className="space-y-unit-1">
            <label className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
              Spotify Client ID
            </label>
            <input
              type="text"
              required
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="e.g. 1a2b3c4d5e6f7g8h9i0j..."
              className="w-full bg-surface-dim border border-outline-variant text-xs text-white px-unit-3 py-unit-2 outline-none focus:border-outline font-mono"
            />
          </div>

          <div className="space-y-unit-1">
            <label className="text-[11px] font-bold text-on-surface-variant uppercase tracking-wider">
              Spotify Client Secret
            </label>
            <input
              type="password"
              required={!existingCredentials}
              value={clientSecret}
              onChange={(e) => setClientSecret(e.target.value)}
              placeholder={existingCredentials?.has_spotify_client_secret ? '••••••••••••••••••••••••••••••••' : 'Enter client secret...'}
              className="w-full bg-surface-dim border border-outline-variant text-xs text-white px-unit-3 py-unit-2 outline-none focus:border-outline font-mono"
            />
          </div>

          {/* Guide toggle */}
          <div className="pt-unit-2">
            <button
              type="button"
              onClick={() => setShowGuide(!showGuide)}
              className="text-xs text-on-surface-variant hover:text-white transition-colors flex items-center gap-unit-1 font-medium underline underline-offset-4"
            >
              {showGuide ? 'Hide Guide' : 'How do I get these credentials in 2 minutes?'}
            </button>

            {showGuide && (
              <div className="mt-unit-3 p-unit-3 border border-outline-variant bg-surface-dim text-xs space-y-unit-3 leading-relaxed">
                <div>
                  <span className="font-bold text-white">1.</span> Open the{' '}
                  <a
                    href="https://developer.spotify.com/dashboard"
                    target="_blank"
                    rel="noreferrer"
                    className="text-success hover:underline font-semibold"
                  >
                    Spotify Developer Dashboard
                  </a>{' '}
                  and log in.
                </div>
                <div>
                  <span className="font-bold text-white">2.</span> Click <strong>"Create App"</strong>. Enter <code>MuSync</code> for both the name and description.
                </div>
                <div>
                  <span className="font-bold text-white">3.</span> Add the following <strong>Redirect URI</strong> inside your Spotify App settings:
                  <div className="mt-unit-2 space-y-unit-1 font-mono text-[10px] bg-black/40 p-unit-2 border border-outline-variant select-all">
                    <div>{API_BASE ? `${API_BASE.replace(/\/$/, '')}/auth/spotify/callback` : 'http://localhost:5001/auth/spotify/callback'}</div>
                  </div>
                </div>
                <div>
                  <span className="font-bold text-white">4.</span> Save the app, click **"Settings"**, copy your <strong>Client ID</strong> and <strong>Client Secret</strong>, and paste them above.
                </div>
              </div>
            )}
          </div>

          {/* Action Footer */}
          <div className="flex flex-col gap-unit-2 pt-unit-4 border-t border-outline-variant">
            <div className="flex gap-unit-2 w-full">
              <button
                type="submit"
                disabled={loading}
                className="flex-1 px-unit-4 py-unit-3 bg-white text-black hover:bg-white/90 font-bold text-xs transition-colors text-center disabled:opacity-50"
              >
                {loading ? 'Saving...' : 'Save & Authorize Connection'}
              </button>
              
              <button
                type="button"
                onClick={onAuthorize}
                className="px-unit-4 py-unit-3 border border-outline-variant text-xs text-white hover:bg-white/5 font-semibold transition-colors"
              >
                Use Shared Server App
              </button>
            </div>
            
            <div className="flex justify-between items-center mt-unit-1">
              {existingCredentials && (
                <button
                  type="button"
                  onClick={handleClear}
                  className="text-[11px] text-error hover:underline transition-colors"
                >
                  Clear custom keys & use defaults
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="text-[11px] text-on-surface-variant hover:text-white hover:underline transition-colors ml-auto"
              >
                Close Settings
              </button>
            </div>
          </div>
        </form>

      </div>
    </div>
  )
}
