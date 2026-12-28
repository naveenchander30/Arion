import { useState } from 'react'
import { ArrowLeft, Info, TriangleAlert } from 'lucide-react'
import { endpoints, errorMessage, loginWithProvider, setStoredAuth } from '../api'
import { GitHubIcon, GoogleIcon } from './brand'
import Logo from './Logo'
import { ThemeToggle } from './Sidebar'
import Button from './ui/Button'
import { Callout, Card, Field, Input } from './ui/primitives'

const MIN_PASSWORD_LENGTH = 8

/** Sign in or create an account (hosted mode). */
export default function LoginPanel({ onAuthSuccess, onBack, notice }) {
  const [mode, setMode] = useState('login') // login | register
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [provider, setProvider] = useState(null)

  const registering = mode === 'register'

  const switchMode = () => {
    setMode(registering ? 'login' : 'register')
    setFieldErrors({})
    setError(null)
  }

  const submit = async (event) => {
    event.preventDefault()
    const errors = {}
    if (!username.trim()) errors.username = 'Enter your username.'
    if (!password) errors.password = 'Enter your password.'
    else if (registering && password.length < MIN_PASSWORD_LENGTH) {
      errors.password = `Use at least ${MIN_PASSWORD_LENGTH} characters.`
    }
    setFieldErrors(errors)
    if (Object.keys(errors).length) return

    setError(null)
    setLoading(true)
    try {
      const request = registering ? endpoints.auth.register : endpoints.auth.login
      const { data } = await request({ username: username.trim(), password })
      setStoredAuth(data.token, data.user_id, data.username)
      onAuthSuccess(data.token, data.user_id, data.username)
    } catch (requestError) {
      setError(errorMessage(requestError, 'Could not sign you in. Please try again.'))
    } finally {
      setLoading(false)
    }
  }

  const continueWith = (name) => {
    setProvider(name)
    loginWithProvider(name)
  }

  return (
    <div className="relative isolate flex min-h-dvh flex-col bg-canvas text-fg">
      <div
        className="bg-grid pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] [mask-image:radial-gradient(ellipse_60%_70%_at_50%_0%,black,transparent)]"
        aria-hidden="true"
      />
      <header className="flex h-14 items-center justify-between px-5 sm:px-8">
        {onBack ? (
          <Button variant="ghost" size="sm" onClick={onBack}>
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back
          </Button>
        ) : (
          <span />
        )}
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-start justify-center px-5 pb-16 pt-6 sm:items-center sm:pt-0">
        <div className="w-full max-w-[380px] animate-fade-up">
          <div className="mb-7 flex flex-col items-center text-center">
            <Logo markClassName="h-9 w-9" withText={false} />
            <h1 className="mt-5 text-[22px] font-semibold tracking-tight text-fg">
              {registering ? 'Create your account' : 'Sign in to MuSync'}
            </h1>
            <p className="mt-1.5 text-sm text-fg-muted">
              {registering ? 'One account for your syncs, schedules and review queue.' : 'Pick up where your playlists left off.'}
            </p>
          </div>

          {notice && (
            <Callout icon={Info} tone="accent" className="mb-4">
              {notice}
            </Callout>
          )}

          <Card className="p-5 sm:p-6">
            <div className="grid gap-2.5">
              <Button variant="secondary" onClick={() => continueWith('google')} loading={provider === 'google'} disabled={loading}>
                {provider !== 'google' && <GoogleIcon />}
                Continue with Google
              </Button>
              <Button variant="secondary" onClick={() => continueWith('github')} loading={provider === 'github'} disabled={loading}>
                {provider !== 'github' && <GitHubIcon />}
                Continue with GitHub
              </Button>
            </div>

            <div className="my-5 flex items-center gap-3" role="separator" aria-label="or">
              <span className="h-px flex-1 bg-line" />
              <span className="text-xs text-fg-subtle" aria-hidden="true">
                or
              </span>
              <span className="h-px flex-1 bg-line" />
            </div>

            <form onSubmit={submit} noValidate className="space-y-4">
              <Field label="Username" error={fieldErrors.username}>
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                )}
              </Field>
              <Field
                label="Password"
                error={fieldErrors.password}
                hint={registering ? `At least ${MIN_PASSWORD_LENGTH} characters.` : undefined}
              >
                {(fieldProps) => (
                  <Input
                    {...fieldProps}
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    autoComplete={registering ? 'new-password' : 'current-password'}
                  />
                )}
              </Field>

              {error && (
                <Callout tone="danger" icon={TriangleAlert}>
                  {error}
                </Callout>
              )}

              <Button variant="primary" type="submit" loading={loading} disabled={Boolean(provider)} className="w-full">
                {registering ? 'Create account' : 'Sign in'}
              </Button>
            </form>
          </Card>

          <p className="mt-5 text-center text-sm text-fg-muted">
            {registering ? 'Already have an account?' : 'New to MuSync?'}{' '}
            <button type="button" onClick={switchMode} className="font-medium text-fg underline-offset-4 hover:underline">
              {registering ? 'Sign in' : 'Create an account'}
            </button>
          </p>
        </div>
      </main>
    </div>
  )
}
