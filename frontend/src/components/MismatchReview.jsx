import { useState, useEffect } from 'react'
import { endpoints } from '../api'

export default function MismatchReview({ jobId, onBack, targetService }) {
  const [failedTracks, setFailedTracks] = useState([])
  const [selectedTrack, setSelectedTrack] = useState(null)
  const [customInput, setCustomInput] = useState('')
  const [loading, setLoading] = useState(true)
  const [resolving, setResolving] = useState(false)
  const [error, setError] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const loadFailedTracks = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await endpoints.sync.getReview(jobId)
      setFailedTracks(res.data)
      if (res.data.length > 0) {
        setSelectedTrack(res.data[0])
      } else {
        setSelectedTrack(null)
      }
    } catch (err) {
      console.error('Failed to load review tracks:', err)
      setError('Failed to fetch failed track records.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadFailedTracks()
  }, [jobId])

  const handleResolve = async (trackId, candidate) => {
    setResolving(true)
    setError('')
    setSuccessMsg('')
    try {
      const payload = {}
      if (targetService === 'ytmusic') {
        payload.videoId = candidate.videoId
      } else if (targetService === 'spotify') {
        payload.uri = candidate.uri
      }

      await endpoints.sync.resolveMismatch(trackId, payload)
      setSuccessMsg(`Successfully resolved "${selectedTrack.track_name}"!`)
      
      // Reload failed tracks list
      const updated = failedTracks.filter(t => t.id !== trackId)
      setFailedTracks(updated)
      if (updated.length > 0) {
        setSelectedTrack(updated[0])
      } else {
        setSelectedTrack(null)
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to resolve match.')
    } finally {
      setResolving(false)
    }
  }

  const handleCustomResolve = async (e) => {
    e.preventDefault()
    if (!customInput.strip && !customInput.trim()) {
      setError('Please input a valid target link or identifier.')
      return
    }

    setResolving(true)
    setError('')
    setSuccessMsg('')
    try {
      const payload = {}
      let val = customInput.trim()

      if (targetService === 'ytmusic') {
        // Extract video ID from YouTube URL if needed
        if (val.includes('youtube.com') || val.includes('youtu.be')) {
          const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/
          const match = val.match(regExp)
          if (match && match[2].length === 11) {
            val = match[2]
          }
        }
        payload.videoId = val
      } else if (targetService === 'spotify') {
        // Extract track ID or URI if it's a link
        if (val.includes('spotify.com/track/')) {
          const parts = val.split('/track/')
          const id = parts[1].split('?')[0]
          val = `spotify:track:${id}`
        }
        payload.uri = val
      }

      await endpoints.sync.resolveMismatch(selectedTrack.id, payload)
      setSuccessMsg(`Successfully resolved "${selectedTrack.track_name}" with custom link!`)
      setCustomInput('')

      const updated = failedTracks.filter(t => t.id !== selectedTrack.id)
      setFailedTracks(updated)
      if (updated.length > 0) {
        setSelectedTrack(updated[0])
      } else {
        setSelectedTrack(null)
      }
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to resolve match with custom link.')
    } finally {
      setResolving(false)
    }
  }

  const formatDuration = (ms) => {
    if (!ms) return 'N/A'
    const totalSecs = Math.floor(ms / 1000)
    const mins = Math.floor(totalSecs / 60)
    const secs = totalSecs % 60
    return `${mins}:${secs.toString().padStart(2, '0')}`
  }

  if (loading) {
    return (
      <div className="p-unit-8 text-center text-on-surface-variant font-mono">
        Loading unmatched tracks and candidates...
      </div>
    )
  }

  return (
    <div className="p-unit-8 bg-black min-h-screen text-white flex flex-col">
      <div className="flex items-center justify-between border-b border-outline-variant pb-unit-4 mb-unit-6">
        <div>
          <h1 className="text-headline-md font-bold tracking-tight mb-unit-1">Resolve Sync Mismatches</h1>
          <p className="text-xs text-on-surface-variant">Review low-confidence and failed tracks for this sync job.</p>
        </div>
        <button
          onClick={onBack}
          className="px-unit-4 py-unit-2 border border-outline text-xs hover:bg-white/5 transition-colors font-medium"
        >
          ← Back to Dashboard
        </button>
      </div>

      {successMsg && (
        <div className="border border-success/20 bg-success/5 text-success text-xs p-unit-3 mb-unit-4 font-mono">
          {successMsg}
        </div>
      )}

      {error && (
        <div className="border border-error/20 bg-error/5 text-error text-xs p-unit-3 mb-unit-4 font-mono">
          {error}
        </div>
      )}

      {failedTracks.length === 0 ? (
        <div className="flex-1 flex flex-col justify-center items-center py-unit-12 border border-dashed border-outline-variant text-center">
          <div className="text-success text-sm font-bold mb-unit-2">All Clear!</div>
          <p className="text-xs text-on-surface-variant mb-unit-4">There are no failed or unresolved tracks left for this job.</p>
          <button
            onClick={onBack}
            className="px-unit-4 py-unit-2 bg-white text-black text-xs font-semibold hover:bg-white/90 transition-colors"
          >
            Return to Dashboard
          </button>
        </div>
      ) : (
        <div className="flex-1 flex gap-unit-6 overflow-hidden h-[calc(100vh-200px)]">
          {/* Left panel: List of failed tracks */}
          <div className="w-1/3 border border-outline-variant bg-surface-dim overflow-y-auto flex flex-col">
            <div className="border-b border-outline-variant p-unit-3 text-label-sm text-on-surface-variant uppercase font-mono tracking-wider">
              Failed Tracks ({failedTracks.length})
            </div>
            <div className="divide-y divide-outline-variant">
              {failedTracks.map((track) => (
                <button
                  key={track.id}
                  onClick={() => {
                    setSelectedTrack(track)
                    setError('')
                    setSuccessMsg('')
                    setCustomInput('')
                  }}
                  className={`w-full text-left p-unit-4 transition-colors hover:bg-surface-bright flex flex-col ${
                    selectedTrack?.id === track.id ? 'bg-surface border-l-2 border-white' : ''
                  }`}
                >
                  <span className="text-xs font-bold text-white line-clamp-1">{track.track_name}</span>
                  <span className="text-[11px] text-on-surface-variant line-clamp-1 mt-unit-1">{track.artist_names}</span>
                  {track.playlist_name && (
                    <span className="text-[9px] text-on-surface-variant uppercase tracking-wider font-mono mt-unit-2">
                      Playlist: {track.playlist_name}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          {/* Right panel: Details and candidates */}
          <div className="flex-1 border border-outline-variant bg-surface flex flex-col overflow-y-auto p-unit-6">
            {selectedTrack && (
              <div className="space-y-unit-6">
                {/* Selected track info */}
                <div className="border-b border-outline-variant pb-unit-4">
                  <div className="text-label-xs text-on-surface-variant uppercase font-mono">Original Song Query</div>
                  <h2 className="text-sm font-bold text-white mt-unit-1">{selectedTrack.track_name}</h2>
                  <p className="text-xs text-on-surface-variant mt-unit-1">by {selectedTrack.artist_names}</p>
                  <div className="flex gap-unit-4 mt-unit-3 text-[10px] text-on-surface-variant font-mono">
                    {selectedTrack.query_album_name && <span>Album: {selectedTrack.query_album_name}</span>}
                    {selectedTrack.query_isrc && <span>ISRC: {selectedTrack.query_isrc}</span>}
                  </div>
                </div>

                {/* Candidate matches */}
                <div>
                  <div className="text-label-xs text-on-surface-variant uppercase font-mono mb-unit-3">Suggested Candidates ({selectedTrack.candidates?.length || 0})</div>
                  {!selectedTrack.candidates || selectedTrack.candidates.length === 0 ? (
                    <div className="text-xs text-on-surface-variant italic font-mono p-unit-4 border border-outline-variant bg-surface-dim">
                      No automated match candidates found. Please search manually using the custom resolver below.
                    </div>
                  ) : (
                    <div className="space-y-unit-2">
                      {selectedTrack.candidates.map((cand, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between border border-outline-variant p-unit-3 bg-surface-dim hover:border-outline transition-colors"
                        >
                          <div className="flex items-center gap-unit-3 flex-1 min-w-0 mr-unit-4">
                            {cand.thumbnail_url ? (
                              <img
                                src={cand.thumbnail_url}
                                alt="Cover"
                                className="w-12 h-12 object-cover border border-outline-variant"
                              />
                            ) : (
                              <div className="w-12 h-12 bg-black border border-outline-variant flex items-center justify-center text-[10px] text-on-surface-variant uppercase font-mono">
                                No Art
                              </div>
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate line-clamp-1">{cand.title}</div>
                              <div className="text-[11px] text-on-surface-variant truncate mt-unit-1 line-clamp-1">
                                {Array.isArray(cand.artists) ? cand.artists.join(', ') : cand.artists}
                              </div>
                              <div className="flex gap-unit-2 mt-unit-1 text-[9px] text-on-surface-variant font-mono">
                                {cand.album_name && <span className="truncate max-w-[150px]">Album: {cand.album_name}</span>}
                                {cand.duration_ms > 0 && <span>• {formatDuration(cand.duration_ms)}</span>}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-unit-3">
                            <div className="text-right">
                              <div className="text-[10px] text-on-surface-variant font-mono">Confidence</div>
                              <div className={`text-xs font-bold font-mono ${
                                cand.match_score >= 0.8 ? 'text-success' : cand.match_score >= 0.6 ? 'text-warning' : 'text-error'
                              }`}>
                                {Math.round(cand.match_score * 100)}%
                              </div>
                            </div>
                            <button
                              disabled={resolving}
                              onClick={() => handleResolve(selectedTrack.id, cand)}
                              className="px-unit-3 py-unit-2 bg-white text-black hover:bg-white/90 text-[11px] font-bold disabled:opacity-50 transition-colors"
                            >
                              Resolve
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Custom Resolution Link input */}
                <div className="border-t border-outline-variant pt-unit-6">
                  <div className="text-label-xs text-on-surface-variant uppercase font-mono mb-unit-2">Custom Resolve Link</div>
                  <form onSubmit={handleCustomResolve} className="space-y-unit-3">
                    <div className="text-[11px] text-on-surface-variant">
                      Paste the direct {targetService === 'spotify' ? 'Spotify track link/URI' : 'YouTube Music track video URL/ID'} below to force add this song:
                    </div>
                    <div className="flex gap-unit-2">
                      <input
                        type="text"
                        value={customInput}
                        onChange={(e) => setCustomInput(e.target.value)}
                        className="flex-1 bg-surface-dim text-white text-xs border border-outline-variant px-unit-3 py-unit-2 outline-none focus:border-outline font-mono"
                        placeholder={
                          targetService === 'spotify'
                            ? 'https://open.spotify.com/track/...'
                            : 'https://music.youtube.com/watch?v=...'
                        }
                        disabled={resolving}
                      />
                      <button
                        type="submit"
                        disabled={resolving || !customInput}
                        className="px-unit-4 py-unit-2 border border-outline text-xs font-bold text-white hover:bg-white/5 disabled:opacity-50 transition-colors"
                      >
                        Resolve Link
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
