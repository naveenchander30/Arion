import { useState } from 'react'
import { endpoints, errorMessage } from '../api'
import { useToast } from '../components/ui/Toast'
import { useAppData } from './appData'

/** Cancel the running sync. No confirmation: what it added stays, and a new sync picks up from there. */
export function useCancel(job) {
  const { refreshJobs } = useAppData()
  const toast = useToast()
  const [sending, setSending] = useState(false)

  const cancel = async () => {
    setSending(true)
    try {
      await endpoints.jobs.cancel(job.id)
      await refreshJobs()
    } catch (error) {
      toast.error('Could not cancel the sync', errorMessage(error))
    } finally {
      setSending(false)
    }
  }

  return { cancel, cancelling: sending || Boolean(job?.cancel_requested) }
}
