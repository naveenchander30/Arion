import { useState } from 'react'
import { ExternalLink, ShieldAlert, TriangleAlert } from 'lucide-react'
import { endpoints, errorMessage } from '../api'
import Button from './ui/Button'
import Dialog from './ui/Dialog'
import { Callout, Field, Kbd, Textarea } from './ui/primitives'

const YTMUSIC_LIBRARY_URL = 'https://music.youtube.com/library'

function Step({ number, children }) {
  return (
    <li className="flex gap-3">
      <span
        className="tnum mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-3 font-mono text-2xs font-medium text-fg-muted"
        aria-hidden="true"
      >
        {number}
      </span>
      <span className="text-sm leading-relaxed text-fg-muted">{children}</span>
    </li>
  )
}

/** YouTube Music has no public API, so MuSync borrows the session of a signed-in browser. */
export default function ConnectYtmusicDialog({ allowed, onClose, onConnected }) {
  const [headers, setHeaders] = useState('')
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  if (!allowed) {
    return (
      <Dialog open onClose={onClose} title="Connect YouTube Music" footer={<Button onClick={onClose}>Close</Button>}>
        <p className="text-sm leading-relaxed text-fg-muted">
          This server does not accept YouTube Music sign-ins, because they give whoever runs it full access to your Google
          account. Run your own copy of MuSync to use it.
        </p>
      </Dialog>
    )
  }

  const submit = async (event) => {
    event.preventDefault()
    if (!headers.trim()) {
      setError('Paste the request headers first.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const { data } = await endpoints.connections.connectYtmusic(headers)
      onConnected(data?.account_name)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Could not connect YouTube Music.'))
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title="Connect YouTube Music"
      description="YouTube Music has no public API, so MuSync uses the session of your signed-in browser."
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="connect-ytmusic" loading={saving}>
            Connect
          </Button>
        </>
      }
    >
      <form id="connect-ytmusic" onSubmit={submit} noValidate className="space-y-5">
        <ol className="space-y-2.5">
          <Step number={1}>
            <a
              href={YTMUSIC_LIBRARY_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-medium text-fg underline underline-offset-4"
            >
              Open your YouTube Music library
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>{' '}
            on a computer and make sure you are signed in.
          </Step>
          <Step number={2}>
            Press <Kbd>F12</Kbd>, open the <span className="text-fg">Network</span> tab, type{' '}
            <code className="font-mono text-[13px] text-fg">browse</code> in its filter box and reload the page.
          </Step>
          <Step number={3}>
            Right-click a <code className="font-mono text-[13px] text-fg">browse</code> request and choose{' '}
            <span className="text-fg">Copy as cURL</span> (Chrome, Edge, Safari) or{' '}
            <span className="text-fg">Copy Request Headers</span> (Firefox).
          </Step>
        </ol>

        <Callout tone="warning" icon={ShieldAlert}>
          These headers give full access to your Google account. Only paste them into a MuSync server you run yourself.
        </Callout>

        <Field
          label="Request headers"
          hint="Stored encrypted. They keep working until you sign out of that browser session."
        >
          {(fieldProps) => (
            <Textarea
              {...fieldProps}
              mono
              data-autofocus
              rows={5}
              value={headers}
              onChange={(event) => {
                setHeaders(event.target.value)
                if (error) setError(null)
              }}
              placeholder="curl 'https://music.youtube.com/youtubei/v1/browse…"
              autoComplete="off"
              spellCheck={false}
            />
          )}
        </Field>

        {error && (
          <Callout tone="danger" icon={TriangleAlert}>
            {error}
          </Callout>
        )}
      </form>
    </Dialog>
  )
}
