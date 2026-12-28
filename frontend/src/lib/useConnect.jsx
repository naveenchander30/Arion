import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { connectDemo, connectSpotify, errorMessage, IS_DEMO } from '../api'
import ConnectYtmusicDialog from '../components/ConnectYtmusicDialog'
import { useToast } from '../components/ui/Toast'
import { useAppData } from './appData'
import { serviceName } from './constants'

const ConnectContext = createContext(null)

/**
 * Lets any screen start connecting a music service. Spotify leaves the page
 * for its consent screen; YouTube Music opens a dialog, because it has no
 * consent screen to go to.
 */
export function ConnectProvider({ children }) {
  const { refreshConnections, ytmusicAllowed } = useAppData()
  const toast = useToast()
  /** The service whose button shows a spinner. Set until the page unloads when leaving for Spotify. */
  const [pending, setPending] = useState(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const connect = useCallback(
    async (service) => {
      if (!IS_DEMO && service === 'ytmusic') {
        setDialogOpen(true)
        return
      }
      setPending(service)
      try {
        if (IS_DEMO) {
          connectDemo(service)
          await refreshConnections()
          toast.success(`${serviceName(service)} connected`, 'Simulated for the demo.')
          setPending(null)
        } else {
          await connectSpotify()
        }
      } catch (error) {
        setPending(null)
        toast.error(`Could not connect ${serviceName(service)}`, errorMessage(error))
      }
    },
    [refreshConnections, toast],
  )

  const value = useMemo(() => ({ connect, pending }), [connect, pending])

  return (
    <ConnectContext.Provider value={value}>
      {children}
      {dialogOpen && (
        <ConnectYtmusicDialog
          allowed={ytmusicAllowed}
          onClose={() => setDialogOpen(false)}
          onConnected={async (accountName) => {
            setDialogOpen(false)
            await refreshConnections()
            toast.success('YouTube Music connected', accountName ? `Signed in as ${accountName}.` : undefined)
          }}
        />
      )}
    </ConnectContext.Provider>
  )
}

export function useConnect() {
  const context = useContext(ConnectContext)
  if (!context) throw new Error('useConnect must be used inside <ConnectProvider>')
  return context
}
