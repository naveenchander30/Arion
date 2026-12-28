import { useCallback, useState } from 'react'
import { connectService, errorMessage } from '../api'
import { useToast } from '../components/ui/Toast'
import { useAppData } from './appData'
import { serviceName } from './constants'

/**
 * Start connecting a music service from any screen.
 * `pending` is the service whose button should show a spinner. In the real app
 * the browser leaves for the provider's consent page, so it stays set until
 * the page unloads; in demo mode the connection flips in place.
 */
export function useConnect() {
  const { refreshConnections } = useAppData()
  const toast = useToast()
  const [pending, setPending] = useState(null)

  const connect = useCallback(
    async (service) => {
      setPending(service)
      try {
        const connectedInPlace = await connectService(service)
        if (connectedInPlace) {
          await refreshConnections()
          toast.success(`${serviceName(service)} connected`, 'Simulated for the demo.')
          setPending(null)
        }
      } catch (error) {
        setPending(null)
        toast.error(`Could not connect ${serviceName(service)}`, errorMessage(error))
      }
    },
    [refreshConnections, toast],
  )

  return { connect, pending }
}
