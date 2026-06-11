import { useState } from 'react'
import { endpoints } from '../api'
import SpotifyCredentialsModal from './SpotifyCredentialsModal'

export default function Auth({ authStatus, onAuthChange }) {
  const [isSpotifyModalOpen, setIsSpotifyModalOpen] = useState(false)

  const handleConnectSpotify = () => {
    window.location.href = endpoints.auth.spotifyLogin()
  }

  const handleConnectYTMusic = () => {
    window.location.href = endpoints.auth.ytmusicLogin()
  }

  return (
    <div className="space-y-unit-2">
      <div className="relative flex items-center">
        <button
          onClick={handleConnectSpotify}
          className={`w-full px-unit-3 py-unit-3 border transition-colors text-left pr-10 ${
            authStatus.spotify
              ? 'border-white/30 bg-white/[0.03]'
              : 'border-outline-variant hover:border-white/30'
          }`}
        >
          <div className="flex items-center gap-unit-2">
            <div className={`w-2 h-2 ${authStatus.spotify ? 'bg-success' : 'bg-outline'}`} />
            <span className="text-xs font-medium">
              {authStatus.spotify ? 'Spotify Connected' : 'Connect Spotify'}
            </span>
          </div>
        </button>
        <button
          onClick={() => setIsSpotifyModalOpen(true)}
          title="Spotify Custom API Credentials"
          className="absolute right-2 p-1.5 text-on-surface-variant hover:text-white transition-colors"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
      </div>

      <button
        onClick={handleConnectYTMusic}
        className={`w-full px-unit-3 py-unit-3 border transition-colors text-left ${
          authStatus.ytmusic
            ? 'border-white/30 bg-white/[0.03]'
            : 'border-outline-variant hover:border-white/30'
        }`}
      >
        <div className="flex items-center gap-unit-2">
          <div className={`w-2 h-2 ${authStatus.ytmusic ? 'bg-success' : 'bg-outline'}`} />
          <span className="text-xs font-medium">
            {authStatus.ytmusic ? 'YT Music Connected' : 'Connect YT Music'}
          </span>
        </div>
      </button>

      <SpotifyCredentialsModal
        isOpen={isSpotifyModalOpen}
        onClose={() => setIsSpotifyModalOpen(false)}
        onAuthorize={handleConnectSpotify}
      />
    </div>
  )
}
