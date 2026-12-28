import { useEffect, useState } from 'react'
import { ArrowLeft, Info, TriangleAlert } from 'lucide-react'
import { endpoints, errorMessage, loginWithProvider, setStoredAuth } from '../api'
import { GitHubIcon, GoogleIcon } from './brand'
import Logo from './Logo'
import Sea from './Sea'
import { ThemeToggle } from './TopNav'
import Button from './ui/Button'
import { Callout, Field, Input } from './ui/primitives'

const MIN_PASSWORD_LENGTH = 8
const PROVIDERS = [
  { id: 'google', name: 'Google', Icon: GoogleIcon },
  { id: 'github', name: 'GitHub', Icon: GitHubIcon },
]

/** Sign in or create an account (hosted mode). */
export default function LoginPanel({ onAuthSuccess, onBack, notice }) {
  const [mode, setMode] = useState('login') // login | register
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(false)
  const [provider, setProvider] = useState(null)

  const [offered, setOffered] = useState([]) // providers this server has keys for

  // Without an answer the password form still works, so a failure needs no message.
  useEffect(() => {
    let current = true
    endpoints.auth.providers().then(
      ({ data }) => current && setOffered(PROVIDERS.filter(({ id }) => data?.[id] === true)),
      () => {},
    )
    return () => {
      current = false
    }
  }, [])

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
    <div className="grid min-h-dvh bg-canvas text-fg lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden flex-col overflow-hidden border-r-[1.5px] border-fg lg:flex" aria-hidden="true">
        <p className="mt-[18vh] select-none px-10 text-[13.5vw] font-black leading-[0.74] tracking-[-0.045em]">Arion</p>
        <Sea className="-mt-[88px] min-h-0 w-full flex-1" />
      </div>

      <div className="flex min-h-dvh flex-col">
        <header className="flex h-[68px] items-center justify-between px-5 sm:px-8">
          {onBack ? (
            <Button variant="ghost" size="sm" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </Button>
          ) : (
            <span />
          )}
          <ThemeToggle />
        </header>

        <main className="flex flex-1 items-start justify-center px-5 pb-16 pt-6 sm:items-center sm:pt-0">
          <div className="w-full max-w-[420px] animate-fade-up">
            <div className="mb-8">
              <Logo markClassName="h-10 w-10" withText={false} />
              <h1 className="display mt-6 text-[40px] text-fg">{registering ? 'Create your account' : 'Sign in to Arion'}</h1>
              <p className="mt-3 font-serif text-lg text-fg-muted">
                {registering ? 'One account for your syncs, schedules and review queue.' : 'Pick up where your playlists left off.'}
              </p>
            </div>

            {notice && (
              <Callout icon={Info} tone="accent" className="mb-4">
                {notice}
              </Callout>
            )}

            <div>
              {offered.length > 0 && (
                <>
                  <div className="grid gap-2.5">
                    {offered.map(({ id, name, Icon }) => (
                      <Button key={id} variant="secondary" onClick={() => continueWith(id)} loading={provider === id} disabled={loading}>
                        {provider !== id && <Icon />}
                        Continue with {name}
                      </Button>
                    ))}
                  </div>

                  <div className="my-5 flex items-center gap-3" role="separator" aria-label="or">
                    <span className="h-px flex-1 bg-line" />
                    <span className="font-serif text-base italic text-fg-subtle" aria-hidden="true">
                      or
                    </span>
                    <span className="h-px flex-1 bg-line" />
                  </div>
                </>
              )}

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

                <Button variant="primary" type="submit" loading={loading} disabled={Boolean(provider)} size="lg" className="w-full">
                  {registering ? 'Create account' : 'Sign in'}
                </Button>
              </form>
            </div>

            <p className="mt-6 text-[15px] text-fg-muted">
              {registering ? 'Already have an account?' : 'New to Arion?'}{' '}
              <button type="button" onClick={switchMode} className="font-bold text-fg underline decoration-accent decoration-2 underline-offset-4">
                {registering ? 'Sign in' : 'Create an account'}
              </button>
            </p>
          </div>
        </main>
      </div>
    </div>
  )
}
