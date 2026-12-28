import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, Copy, ExternalLink, LogOut, Monitor, Moon, Sun, TriangleAlert } from 'lucide-react'
import { API_BASE, endpoints, errorMessage, IS_DEMO } from '../api'
import { useAppData } from '../lib/appData'
import { APP_VERSION, REPO_URL, SERVICE_IDS, serviceName } from '../lib/constants'
import { useTheme } from '../lib/theme'
import { useConnect } from '../lib/useConnect'
import { GitHubIcon, ServiceIcon } from './brand'
import { Page } from './layout'
import Button from './ui/Button'
import { ConfirmDialog } from './ui/Dialog'
import { Callout, Card, Dot, Field, Input, Segmented, Skeleton } from './ui/primitives'
import { useToast } from './ui/Toast'

const SPOTIFY_DASHBOARD_URL = 'https://developer.spotify.com/dashboard'

function Section({ title, description, children }) {
  return (
    <section className="grid gap-x-14 gap-y-5 py-10 md:grid-cols-[300px_minmax(0,1fr)]">
      <div>
        <h2 className="text-2xl font-extrabold tracking-[-0.025em] text-fg">{title}</h2>
        {description && <p className="mt-2 font-serif text-[17px] leading-snug text-fg-muted">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  )
}

function Connections() {
  const { connections, accounts, connectionsLoaded, refreshConnections } = useAppData()
  const { connect, pending } = useConnect()
  const toast = useToast()
  const [leaving, setLeaving] = useState(null) // the service the confirmation is about
  const [busy, setBusy] = useState(false)

  const disconnect = async () => {
    setBusy(true)
    try {
      await endpoints.connections.disconnect(leaving)
      await refreshConnections()
      toast.success(`${serviceName(leaving)} disconnected`)
    } catch (error) {
      toast.error(`Could not disconnect ${serviceName(leaving)}`, errorMessage(error))
    } finally {
      setBusy(false)
      setLeaving(null)
    }
  }

  return (
    <>
      <Card className="divide-y divide-line">
        {SERVICE_IDS.map((service) => {
          const connected = connections[service]
          return (
            <div key={service} className="flex items-center flex-wrap gap-x-4 gap-y-3 px-4 py-4 sm:px-5">
              <ServiceIcon service={service} className="h-8 w-8" title="" />
              <div className="min-w-0 flex-1 basis-40">
                <p className="text-[17px] font-bold text-fg">{serviceName(service)}</p>
                {!connectionsLoaded ? (
                  <Skeleton className="mt-1.5 h-3 w-20" />
                ) : (
                  <p className="mt-0.5 flex items-center gap-1.5 text-[15px] text-fg-muted">
                    <Dot tone={connected ? 'success' : 'neutral'} />
                    <span className="truncate">
                      {connected ? (accounts[service] ? `Connected as ${accounts[service]}` : 'Connected') : 'Not connected'}
                    </span>
                  </p>
                )}
              </div>
              {connectionsLoaded && connected && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setLeaving(service)}
                  aria-label={`Disconnect ${serviceName(service)}`}
                >
                  Disconnect
                </Button>
              )}
              {connectionsLoaded && (
                <Button
                  variant={connected ? 'ghost' : 'secondary'}
                  size="sm"
                  onClick={() => connect(service)}
                  loading={pending === service}
                  aria-label={`${connected ? 'Reconnect' : 'Connect'} ${serviceName(service)}`}
                >
                  {connected ? 'Reconnect' : 'Connect'}
                </Button>
              )}
            </div>
          )
        })}
      </Card>
      <ConfirmDialog
        open={Boolean(leaving)}
        onCancel={() => setLeaving(null)}
        onConfirm={disconnect}
        busy={busy}
        title={leaving ? `Disconnect ${serviceName(leaving)}?` : 'Disconnect?'}
        description="Arion deletes the saved sign-in, and schedules that use it stop working. Your playlists and sync history stay."
        confirmLabel="Disconnect"
      />
    </>
  )
}

function CopyField({ label, value, hint }) {
  const [copied, setCopied] = useState(false)
  const timer = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setCopied(false), 1800)
    } catch {
      // Clipboard access can be refused; the field is selectable as a fallback.
    }
  }

  return (
    <div>
      <p className="mb-1.5 text-sm font-bold text-fg">{label}</p>
      <div className="flex items-start gap-2">
        <code className="min-h-10 min-w-0 flex-1 select-all break-all border-[1.5px] border-line-strong bg-surface-2 px-3 py-2 font-mono text-[13px] leading-[21px] text-fg">
          {value}
        </code>
        <Button variant="secondary" onClick={copy} aria-label={`Copy ${label.toLowerCase()}`}>
          {copied ? <Check className="h-4 w-4 text-success" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      {hint && <p className="mt-1.5 text-sm text-fg-subtle">{hint}</p>}
    </div>
  )
}

/** Bring-your-own Spotify developer app (client ID and secret). */
function SpotifyKeys() {
  const toast = useToast()
  const [status, setStatus] = useState('loading') // loading | ready | error
  const [loadError, setLoadError] = useState(null)
  const [saved, setSaved] = useState({ clientId: '', hasSecret: false, redirectUri: '' })
  const [clientId, setClientId] = useState('')
  const [secret, setSecret] = useState('')
  const [errors, setErrors] = useState({})
  const [saving, setSaving] = useState(false)
  const [confirmRemove, setConfirmRemove] = useState(false)
  const [removing, setRemoving] = useState(false)

  const load = useCallback(async () => {
    try {
      const { data } = await endpoints.settings.getSpotify()
      const next = { clientId: data?.spotify_client_id || '', hasSecret: Boolean(data?.has_spotify_client_secret), redirectUri: data?.redirect_uri || '' }
      setSaved(next)
      setClientId(next.clientId)
      setSecret('')
      setStatus('ready')
    } catch (error) {
      setLoadError(errorMessage(error, 'Could not load your Spotify app settings.'))
      setStatus('error')
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const usingOwn = Boolean(saved.clientId && saved.hasSecret)

  const save = async (event) => {
    event.preventDefault()
    // The server clears both values if either is missing, so insist on both.
    const nextErrors = {}
    if (!clientId.trim()) nextErrors.clientId = 'Enter the client ID.'
    if (!secret.trim()) nextErrors.secret = usingOwn ? 'Enter the secret again to save changes.' : 'Enter the client secret.'
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    setSaving(true)
    try {
      await endpoints.settings.saveSpotify({ spotify_client_id: clientId.trim(), spotify_client_secret: secret.trim() })
      await load()
      toast.success('Spotify app saved', 'Reconnect Spotify so the new keys take effect.')
    } catch (error) {
      toast.error('Could not save your Spotify app', errorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    setRemoving(true)
    try {
      await endpoints.settings.saveSpotify({ spotify_client_id: '', spotify_client_secret: '' })
      await load()
      setConfirmRemove(false)
      toast.success('Spotify app removed', "Arion is back on the server's default keys.")
    } catch (error) {
      toast.error('Could not remove your Spotify app', errorMessage(error))
    } finally {
      setRemoving(false)
    }
  }

  if (status === 'loading') {
    return (
      <Card className="space-y-4 p-4" aria-busy="true">
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-full" />
        <Skeleton className="h-9 w-2/3" />
      </Card>
    )
  }

  if (status === 'error') {
    return (
      <Callout
        tone="danger"
        icon={TriangleAlert}
        title="Could not load your Spotify app settings"
        action={
          <Button variant="secondary" size="sm" onClick={load}>
            Try again
          </Button>
        }
      >
        {loadError}
      </Callout>
    )
  }

  return (
    <>
      <Card className="p-4 sm:p-6">
        <div className="mb-5 flex items-center gap-2 text-[15px]">
          <Dot tone={usingOwn ? 'success' : 'neutral'} />
          <span className="text-fg-muted">{usingOwn ? 'Using your own Spotify app.' : "Using the server's default Spotify app."}</span>
        </div>

        <div className="space-y-5">
          <CopyField
            label="Redirect URI"
            value={saved.redirectUri}
            hint="Add this exact address under Redirect URIs in your Spotify app."
          />

          <form onSubmit={save} noValidate className="space-y-5">
            <Field label="Client ID" error={errors.clientId}>
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  mono
                  value={clientId}
                  onChange={(event) => setClientId(event.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                />
              )}
            </Field>
            <Field
              label="Client secret"
              error={errors.secret}
              hint={usingOwn ? 'A secret is saved. It is stored encrypted and never shown again.' : 'Stored encrypted. It is never shown again.'}
            >
              {(fieldProps) => (
                <Input
                  {...fieldProps}
                  mono
                  type="password"
                  value={secret}
                  onChange={(event) => setSecret(event.target.value)}
                  placeholder={usingOwn ? '••••••••••••••••' : ''}
                  autoComplete="new-password"
                  spellCheck={false}
                />
              )}
            </Field>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button variant="ghost" size="sm" href={SPOTIFY_DASHBOARD_URL} target="_blank" rel="noreferrer">
                Open the Spotify dashboard
                <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <div className="flex gap-2">
                {usingOwn && (
                  <Button variant="ghost" onClick={() => setConfirmRemove(true)} disabled={saving}>
                    Remove
                  </Button>
                )}
                <Button variant="primary" type="submit" loading={saving}>
                  Save
                </Button>
              </div>
            </div>
          </form>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmRemove}
        onCancel={() => setConfirmRemove(false)}
        onConfirm={remove}
        busy={removing}
        title="Remove your Spotify app?"
        description="Arion goes back to the server's default keys. You will need to reconnect Spotify."
        confirmLabel="Remove"
      />
    </>
  )
}

const THEME_OPTIONS = [
  { value: 'dark', label: 'Dark', icon: <Moon className="h-3.5 w-3.5" aria-hidden="true" /> },
  { value: 'light', label: 'Light', icon: <Sun className="h-3.5 w-3.5" aria-hidden="true" /> },
  { value: 'system', label: 'System', icon: <Monitor className="h-3.5 w-3.5" aria-hidden="true" /> },
]

function Fact({ label, children }) {
  return (
    <div className="flex items-baseline justify-between gap-6 px-4 py-3">
      <dt className="shrink-0 text-[15px] text-fg-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right text-[15px] text-fg">{children}</dd>
    </div>
  )
}

export default function Settings({ username, canLogOut = false, onLogout }) {
  const { theme, setTheme } = useTheme()

  return (
    <Page title="Settings" width="max-w-[1080px]">
      <div className="divide-y-[1.5px] divide-fg border-t-[1.5px] border-fg">
        <Section
          title="Connections"
          description="Sign-ins are stored encrypted on this server. Arion never sees your passwords."
        >
          <Connections />
        </Section>

        <Section
          title="Spotify app"
          description="Spotify limits each developer app to a handful of invited users, so Arion can use an app that you own. Create one in the Spotify dashboard, then paste its keys here."
        >
          <SpotifyKeys />
        </Section>

        <Section title="Appearance" description="Dark by default. System follows your device.">
          <Segmented label="Theme" value={theme} onChange={setTheme} options={THEME_OPTIONS} />
        </Section>

        <Section title="Account">
          <Card className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
            {IS_DEMO ? (
              <p className="text-[15px] text-fg-muted">You are exploring the demo. Nothing here is saved to a server.</p>
            ) : canLogOut ? (
              <>
                <p className="min-w-0 truncate text-[15px] text-fg-muted">
                  Signed in as <span className="font-medium text-fg">{username || 'your account'}</span>
                </p>
                <Button variant="secondary" size="sm" onClick={onLogout}>
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  Log out
                </Button>
              </>
            ) : (
              <p className="text-[15px] text-fg-muted">Self-hosted, single user. There is no account to sign in to.</p>
            )}
          </Card>
        </Section>

        <Section title="About">
          <Card>
            <dl className="divide-y divide-line">
              <Fact label="Version">
                <span className="tnum font-mono">{APP_VERSION}</span>
              </Fact>
              <Fact label="Server">
                {IS_DEMO ? 'Simulated in your browser' : <span className="font-mono">{API_BASE || window.location.origin}</span>}
              </Fact>
              <Fact label="License">GPL-3.0</Fact>
              <Fact label="Source">
                <a
                  href={REPO_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium text-fg underline-offset-4 hover:underline"
                >
                  <GitHubIcon className="h-3.5 w-3.5" />
                  GitHub
                </a>
              </Fact>
            </dl>
          </Card>
        </Section>
      </div>
    </Page>
  )
}
