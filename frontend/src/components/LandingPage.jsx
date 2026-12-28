import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Plus } from 'lucide-react'
import { buildScript, REVIEW_TEMPLATES } from '../demo/data'
import { cn } from '../lib/cn'
import { AUTO_MATCH_THRESHOLD, REPO_URL } from '../lib/constants'
import { AlbumArt, GitHubIcon } from './brand'
import Crossing from './Crossing'
import { COLUMN } from './layout'
import LiveSyncCard from './LiveSyncCard'
import Logo from './Logo'
import Rise from './Rise'
import Sea from './Sea'
import { ThemeToggle } from './TopNav'
import Button from './ui/Button'
import { Rows } from './ui/primitives'

const SETUP_GUIDE_URL = `${REPO_URL}/blob/main/SETUP.md`
const THRESHOLD = Math.round(AUTO_MATCH_THRESHOLD * 100)

/** The signals in a match score and their weights (backend/sync/matcher.py). */
const SIGNALS = [
  { name: 'Title', share: 50, look: 'text-fg', note: 'Compared once version tags and featured artists are set aside.' },
  { name: 'Artist', share: 35, look: 'text-line-strong', note: 'Every credited artist is checked, whatever the order.' },
  { name: 'Length', share: 15, look: 'text-accent', note: 'A difference of up to three seconds scores full marks.' },
]

const STEPS = [
  {
    title: 'Connect both libraries',
    body: 'Approve Arion in Spotify, and hand it the session of your signed-in YouTube Music tab. Both are stored encrypted.',
  },
  {
    title: 'Pick a direction',
    body: 'Preview what a sync would do, then run it. Run it again whenever you like: it only adds what is missing.',
  },
  {
    title: 'Settle the close calls',
    body: 'Tracks it is not sure about wait in a review queue with the closest results. Your answers are remembered.',
  },
]

const RULES = [
  {
    title: 'Versions have to agree',
    body: 'Live, remix, acoustic, cover and instrumental count as different recordings. If the two sides disagree, the score cannot pass 60%.',
  },
  {
    title: 'Cover art settles close calls',
    body: `From 78% up to ${THRESHOLD}%, the two covers are compared. Matching art tips the balance, unless the title, artist or length already spoke against it.`,
  },
  {
    title: `Below ${THRESHOLD}%, it waits for you`,
    body: 'Nothing under the bar is added. The track goes to your review queue with its candidates and what speaks against each.',
  },
]

const FAQ = [
  {
    q: 'What gets copied?',
    a: 'Playlists and the tracks in them. From YouTube Music that includes Liked Music. Spotify’s Liked Songs, saved albums and podcasts are left alone.',
  },
  {
    q: 'Will it remove or reorder anything?',
    a: 'No. A sync only adds tracks to the target library. It never deletes, and it never touches the source.',
  },
  {
    q: 'Can I run the same sync twice?',
    a: 'Yes. It compares both playlists first and adds only what is missing, so a second run adds nothing. A sync that was cancelled or interrupted is finished by starting it again.',
  },
  {
    q: 'What happens to a track it cannot match?',
    a: `It is held back. You see the closest results with their scores, and you can accept one, paste a link to the right track, or leave it out for good. Only matches at ${THRESHOLD}% or higher are added without asking.`,
  },
  {
    q: 'Why would I need my own Spotify app?',
    a: 'Spotify limits each developer app to its owner and a handful of invited users. Registering your own app takes a few minutes and makes you the owner. Settings shows the redirect address to register and where to paste the keys.',
  },
  {
    q: 'How does it reach YouTube Music?',
    a: 'YouTube Music has no public API. Arion uses the open-source ytmusicapi library with the session of your signed-in browser. That session gives full access to your Google account, so only connect it to a server you run yourself. It is unofficial and can break when YouTube changes something.',
  },
  {
    q: 'Where are my sign-ins kept?',
    a: 'In the database of the Arion server you use, encrypted. If you self-host, that database is yours.',
  },
  {
    q: 'Is Arion affiliated with Spotify or YouTube?',
    a: 'No. It is an independent open-source project that works through your own accounts.',
  },
]

/** A looping, sample-data version of the live sync card for the hero. */
function usePreviewJob() {
  const script = useMemo(() => buildScript(), [])
  const [step, setStep] = useState(4)

  useEffect(() => {
    const reduceMotion = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion) return undefined
    const timer = setInterval(() => setStep((value) => (value + 1) % script.length), 2400)
    return () => clearInterval(timer)
  }, [script.length])

  const current = script[step]
  const done = script.slice(0, step)
  const held = done.filter((entry) => entry.review).length

  return {
    id: 'preview',
    status: 'running',
    source_service: 'spotify',
    target_service: 'ytmusic',
    progress_percentage: Math.round((step / script.length) * 100),
    total_playlists: new Set(script.map((entry) => entry.playlist)).size,
    added_tracks: done.length - held,
    failed_tracks: held,
    started_at: null,
    current_playlist_name: current.playlist,
    current_track_name: current.title,
    current_track_artist: current.artist,
    current_track_image_url: current.art,
  }
}

const reducedMotion = () =>
  typeof window.matchMedia !== 'function' || window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The hero's leap: it sets off when the page opens, and scrolling carries it to the far shore. */
function useLeap() {
  const [progress, setProgress] = useState(() => (reducedMotion() ? 0.6 : 0))

  useEffect(() => {
    if (reducedMotion()) return undefined
    let frame = 0
    let opened = 0
    const begin = performance.now()
    const place = () => setProgress(opened + (1 - opened) * Math.min(1, window.scrollY / (window.innerHeight * 0.75)))
    const open = (time) => {
      const share = Math.max(0, Math.min(1, (time - begin) / 2600))
      opened = 0.6 * (1 - (1 - share) ** 3)
      place()
      if (share < 1) frame = requestAnimationFrame(open)
    }
    frame = requestAnimationFrame(open)
    window.addEventListener('scroll', place, { passive: true })
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', place)
    }
  }, [])

  return progress
}

function Leap() {
  const progress = useLeap()
  return (
    <div className="relative" aria-hidden="true">
      <Crossing progress={progress} rise={76} dolphin={0.125} asks={[9, 23, 30, 50]} className="hidden sm:block" />
      <Crossing progress={progress} width={420} rise={56} count={26} asks={[5, 17]} dolphin={0.24} className="sm:hidden" />
      <div className="mt-3 flex justify-between font-serif text-base italic text-fg-muted sm:text-lg">
        <span>Spotify</span>
        <span>YouTube Music</span>
      </div>
    </div>
  )
}

/** A real review from the sample library: pick a result and see how far its score gets. */
function ScoreTrial() {
  const { candidates } = REVIEW_TEMPLATES['Paper Planets (Live at Red Rocks)']
  const [chosen, setChosen] = useState(0)
  const candidate = candidates[chosen]
  const percent = Math.round(candidate.match_score * 100)

  return (
    <div>
      <p className="font-serif text-lg text-fg-muted">
        Say the playlist has <span className="text-fg">Paper Planets (Live at Red Rocks)</span> by The Lanterns, and that exact recording is
        not there. Which of these would you accept?
      </p>
      <div role="radiogroup" aria-label="Search results" className="mt-6 grid border-[1.5px] border-line-strong md:grid-cols-3">
        {candidates.map((option, index) => (
          <button
            key={option.videoId}
            type="button"
            role="radio"
            aria-checked={index === chosen}
            onClick={() => setChosen(index)}
            className={cn(
              'flex items-center gap-4 border-line-strong p-4 text-left transition-colors focus-visible:-outline-offset-2 max-md:[&+&]:border-t-[1.5px] md:[&+&]:border-l-[1.5px]',
              index === chosen ? 'bg-inverse text-inverse-fg' : 'hover:bg-surface-2',
            )}
          >
            <AlbumArt src={option.thumbnail_url} className="h-12 w-12" />
            <span className="min-w-0">
              <span className="block font-bold leading-snug">{option.title}</span>
              <span className={cn('block text-sm', index !== chosen && 'text-fg-muted')}>{option.artists.join(', ')}</span>
            </span>
          </button>
        ))}
      </div>

      <div className="mt-12 flex items-end gap-5">
        <p className="display text-[72px] tabular-nums text-fg sm:text-[120px]">{percent}%</p>
        <p className="pb-2 font-serif text-lg leading-snug text-fg-muted sm:pb-4 sm:text-xl" aria-live="polite">
          {candidate.reasons.join('. ')}.<br />
          <span className="text-accent">Not added. Arion asks you.</span>
        </p>
      </div>
      <div className="relative mt-10 h-14" aria-hidden="true">
        <div className="marks h-full w-full text-line" style={{ '--n': 100 }} />
        <div
          className="absolute inset-0 transition-[clip-path] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}
        >
          <div className="marks h-full w-full text-fg" style={{ '--n': 100 }} />
        </div>
        <span className="absolute -bottom-2 -top-8 w-[3px] bg-accent" style={{ left: `${THRESHOLD}%` }} />
        <span className="absolute -top-8 -translate-x-full whitespace-nowrap pr-3 font-serif text-base italic text-accent" style={{ left: `${THRESHOLD}%` }}>
          Added without asking from {THRESHOLD}%
        </span>
      </div>
    </div>
  )
}

function ScoreFigure() {
  const summary = SIGNALS.map((signal) => `${signal.name} ${signal.share}%`).join(', ')
  return (
    <figure className="m-0">
      <figcaption className="text-2xl font-extrabold tracking-[-0.025em] text-fg">What a score is made of</figcaption>
      <div className="mt-6 flex h-14" role="img" aria-label={`Share of the score: ${summary}.`}>
        {SIGNALS.map((signal) => (
          <span key={signal.name} className={cn('marks h-full', signal.look)} style={{ '--n': signal.share, width: `${signal.share}%` }} />
        ))}
      </div>
      <dl className="mt-6 grid gap-x-10 gap-y-6 md:grid-cols-3">
        {SIGNALS.map((signal) => (
          <div key={signal.name}>
            <dt className="flex items-baseline gap-2.5 text-lg font-bold text-fg">
              <span className={cn('h-4 w-1 translate-y-0.5 bg-current', signal.look)} aria-hidden="true" />
              {signal.name}
              <span className="tnum ml-auto md:ml-0">{signal.share}%</span>
            </dt>
            <dd className="mt-1.5 font-serif text-[17px] leading-snug text-fg-muted">{signal.note}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-6 font-serif text-base italic text-fg-subtle">
        Weights when the album and length are both known. They shift towards title and artist when one is missing.
      </p>
    </figure>
  )
}

const HEADLINE = 'text-[44px] text-fg sm:text-[72px] lg:text-[96px]'

const NAV = [
  { href: '#how', label: 'How it crosses' },
  { href: '#matching', label: 'Matching' },
  { href: '#self-host', label: 'Run it yourself' },
  { href: '#faq', label: 'Questions' },
]

/**
 * The public front door.
 * mode="hosted": sign-up is available, so the main action is "Get started".
 * mode="demo":   a showcase deployment, so the main action opens the demo.
 */
export default function LandingPage({ mode = 'hosted', onGetStarted, onTryDemo }) {
  const demoSite = mode === 'demo'
  const primaryLabel = demoSite ? 'Open the demo' : 'Get started'
  const primaryAction = demoSite ? onTryDemo : onGetStarted
  const job = usePreviewJob()

  return (
    <div id="top" className="min-h-dvh overflow-x-clip bg-canvas text-fg">
      <header className="sticky top-0 z-40 bg-canvas">
        <div className={cn(COLUMN, 'flex h-[68px] items-center gap-3')}>
          <a href="#top" aria-label="Arion home">
            <Logo />
          </a>
          <nav aria-label="Sections" className="ml-auto hidden items-center gap-8 md:flex">
            {NAV.map((item) => (
              <a key={item.href} href={item.href} className="text-[15px] font-semibold text-fg-muted decoration-accent decoration-2 underline-offset-8 hover:text-fg hover:underline">
                {item.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1 md:ml-6">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="Arion on GitHub (opens in a new tab)"
              className="flex h-9 w-9 items-center justify-center text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <GitHubIcon className="h-[18px] w-[18px]" />
            </a>
            <ThemeToggle />
            <Button variant="primary" size="sm" onClick={primaryAction} className="ml-2">
              {demoSite ? 'Open the demo' : 'Sign in'}
            </Button>
          </div>
        </div>
      </header>

      <main>
        {/* The name stands in the sea; the leap goes over it. */}
        <section className="flex min-h-[calc(100svh-68px)] flex-col">
          <div className={COLUMN}>
            <Leap />
          </div>
          <p
            className="mt-5 select-none whitespace-nowrap text-center text-[25.2vw] font-black leading-[0.72] tracking-[-0.045em] text-fg sm:text-[min(23vw,37svh,340px)]"
            aria-hidden="true"
          >
            ARION
          </p>
          <Sea className="relative -mt-[calc(64px+min(3.4vw,44px))] min-h-[210px] w-full flex-1" />
          <div className={cn(COLUMN, 'relative pb-10 pt-4')}>
            <div className="grid items-end gap-x-12 gap-y-6 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
              <h1 className="display text-[40px] sm:text-[56px]">
                <span className="block">Your playlists,</span> <span className="block">carried across.</span>
              </h1>
              <p className="max-w-[440px] font-serif text-lg leading-snug text-fg-muted lg:justify-self-center">
                Arion copies playlists between Spotify and YouTube Music. It adds the songs it is sure of and asks you about the rest.
              </p>
              <div className="flex flex-wrap gap-3">
                <Button variant="accent" size="lg" onClick={primaryAction}>
                  {primaryLabel}
                  <ArrowRight className="h-5 w-5" aria-hidden="true" />
                </Button>
                {demoSite ? (
                  <Button variant="secondary" size="lg" href={REPO_URL} target="_blank" rel="noreferrer">
                    View the source
                  </Button>
                ) : (
                  <Button variant="secondary" size="lg" onClick={onTryDemo}>
                    Try the demo
                  </Button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* The story behind the name */}
        <section className={cn(COLUMN, 'py-28 sm:py-44')}>
          <Rise as="p" className="max-w-[1050px] !leading-[1.08] text-[32px] text-fg sm:text-[52px] lg:text-[64px]">
            Sailors wanted Arion’s money and told him to jump. He sang one last song, jumped, and a dolphin carried him to shore.
          </Rise>
          <p className="mt-8 font-serif text-xl italic text-fg-subtle">
            Herodotus, Histories 1.24. This Arion does the carrying, and nobody has to jump.
          </p>
        </section>

        <section id="how" className="scroll-mt-16">
          <div className={COLUMN}>
            <Rise className={HEADLINE}>Three steps, then calm water.</Rise>
            <Rows as="ol" className="mt-14">
              {STEPS.map((step, index) => (
                <li key={step.title} className="grid items-baseline gap-x-10 gap-y-2 py-8 md:grid-cols-[5rem_1fr_1.1fr]">
                  <span className="display text-5xl text-accent" aria-hidden="true">
                    {index + 1}
                  </span>
                  <h3 className="text-[28px] font-extrabold leading-tight tracking-[-0.03em] text-fg">{step.title}</h3>
                  <p className="font-serif text-lg leading-relaxed text-fg-muted">{step.body}</p>
                </li>
              ))}
            </Rows>
            {/* The real component on sample data. Decorative, so hidden from assistive tech. */}
            <div className="mt-20" aria-hidden="true">
              <LiveSyncCard job={job} staticClock />
              <p className="mt-3 font-serif text-base italic text-fg-subtle">Made-up songs, real interface. The demo runs these same screens.</p>
            </div>
          </div>
        </section>

        <section id="matching" className="scroll-mt-16 pt-32 sm:pt-48">
          <div className={COLUMN}>
            <Rise className={HEADLINE}>It would rather ask than guess.</Rise>
            <div className="mt-14">
              <ScoreTrial />
            </div>
          </div>
        </section>

        {/* The one flooded screen: the rule everything else follows from. */}
        <section className="mt-32 bg-flood text-flood-fg sm:mt-44">
          <div className={cn(COLUMN, 'py-20 sm:py-28')}>
            <p className="display text-[44vw] !leading-[0.78] !tracking-[-0.06em] lg:text-[min(40vw,620px)]">{THRESHOLD}%</p>
            <Rise as="p" className="mt-12 max-w-[900px] text-[32px] !leading-[1.05] sm:text-[52px]">
              At or above it, the song is added. Below it, you decide.
            </Rise>
          </div>
        </section>

        <section className="pt-28 sm:pt-40">
          <div className={COLUMN}>
            <ScoreFigure />
            <ul className="mt-20 grid gap-x-10 gap-y-10 border-t-[1.5px] border-fg pt-8 md:grid-cols-3">
              {RULES.map((rule) => (
                <li key={rule.title}>
                  <h3 className="text-[22px] font-extrabold leading-tight tracking-[-0.025em] text-fg">{rule.title}</h3>
                  <p className="mt-3 font-serif text-lg leading-relaxed text-fg-muted">{rule.body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="self-host" className="scroll-mt-16 pt-32 sm:pt-48">
          <div className={COLUMN}>
            <Rise className={HEADLINE}>Your ship, your crew, your keys.</Rise>
            <div className="mt-12 grid items-start gap-x-16 gap-y-12 lg:grid-cols-2">
              <div>
                <p className="max-w-[540px] font-serif text-xl leading-relaxed text-fg-muted">
                  Arion is built to run on a machine you control. Your sign-ins stay in your own database, and nobody else can use them.
                </p>
                <div className="mt-8 flex flex-wrap gap-3">
                  <Button variant="primary" size="lg" href={SETUP_GUIDE_URL} target="_blank" rel="noreferrer">
                    Read the setup guide
                    <ArrowRight className="h-5 w-5" aria-hidden="true" />
                  </Button>
                  <Button variant="secondary" size="lg" href={REPO_URL} target="_blank" rel="noreferrer">
                    <GitHubIcon className="h-5 w-5" />
                    Source on GitHub
                  </Button>
                </div>
              </div>
              <div>
                <h3 className="font-serif text-lg italic text-fg-subtle">What you need</h3>
                <Rows className="mt-3">
                  {[
                    ['Docker', 'Brings the app, PostgreSQL and Redis up with one command.'],
                    ['A Spotify developer app', 'For its client ID and secret.'],
                    ['A signed-in browser', 'To connect YouTube Music.'],
                  ].map(([name, purpose]) => (
                    <li key={name} className="py-5">
                      <p className="text-xl font-bold tracking-[-0.02em] text-fg">{name}</p>
                      <p className="mt-0.5 font-serif text-lg text-fg-muted">{purpose}</p>
                    </li>
                  ))}
                </Rows>
                <p className="mt-4 text-sm text-fg-subtle">Built with Flask, Celery, PostgreSQL, Redis and React.</p>
              </div>
            </div>
          </div>
        </section>

        <section id="faq" className="scroll-mt-16 pt-32 sm:pt-48">
          <div className={COLUMN}>
            <Rise className={HEADLINE}>Before you cast off.</Rise>
            <Rows as="div" className="mt-14">
              {FAQ.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 text-xl font-bold tracking-[-0.02em] text-fg hover:text-accent sm:text-2xl [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <Plus className="h-6 w-6 shrink-0 text-accent transition-transform duration-300 group-open:rotate-45" aria-hidden="true" />
                  </summary>
                  <p className="max-w-[760px] pb-8 pr-8 font-serif text-lg leading-relaxed text-fg-muted">{item.a}</p>
                </details>
              ))}
            </Rows>
          </div>
        </section>

        <section className="pt-32 sm:pt-48">
          <div className={cn(COLUMN, 'relative flex flex-wrap items-end justify-between gap-x-10 gap-y-8')}>
            <Rise className={HEADLINE}>Carry yours over.</Rise>
            <Button variant="accent" size="lg" onClick={primaryAction} className="lg:mb-3">
              {primaryLabel}
              <ArrowRight className="h-5 w-5" aria-hidden="true" />
            </Button>
          </div>
          <Sea className="mt-6 h-[320px] w-full" />
        </section>
      </main>

      <footer className={cn(COLUMN, 'flex flex-wrap items-center justify-between gap-x-8 gap-y-4 pb-10 pt-4')}>
        <Logo markClassName="h-6 w-6" />
        <p className="font-serif text-base text-fg-subtle">
          GPL-3.0 licensed. Not affiliated with Spotify or YouTube; both names belong to their owners.
        </p>
        <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 text-[15px] font-semibold text-fg-muted hover:text-fg">
          <GitHubIcon className="h-4 w-4" />
          GitHub
        </a>
      </footer>
    </div>
  )
}
