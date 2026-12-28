import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, ArrowRight, Check, ChevronDown, ListChecks, Plug } from 'lucide-react'
import { buildScript, REVIEW_TEMPLATES } from '../demo/data'
import { cn } from '../lib/cn'
import { AUTO_MATCH_THRESHOLD, REPO_URL } from '../lib/constants'
import { AlbumArt, Confidence, GitHubIcon, ServiceIcon } from './brand'
import LiveSyncCard from './LiveSyncCard'
import Logo from './Logo'
import { ThemeToggle } from './Sidebar'
import Button from './ui/Button'
import { Card, Eyebrow } from './ui/primitives'

const SETUP_GUIDE_URL = `${REPO_URL}/blob/main/SETUP.md`
const THRESHOLD = Math.round(AUTO_MATCH_THRESHOLD * 100)

/** The signals in a match score and their weights (backend/sync/matcher.py). */
const SIGNALS = [
  { name: 'Title', share: 50, color: 'bg-chart-1', note: 'Compared once version tags and featured artists are set aside.' },
  { name: 'Artist', share: 35, color: 'bg-chart-2', note: 'Every credited artist is checked, whatever the order.' },
  { name: 'Length', share: 15, color: 'bg-chart-3', note: 'A difference of up to three seconds scores full marks.' },
]

const STEPS = [
  {
    icon: Plug,
    title: 'Connect both libraries',
    body: 'Approve MuSync in Spotify, and hand it the session of your signed-in YouTube Music tab. Both are stored encrypted.',
  },
  {
    icon: ArrowLeftRight,
    title: 'Pick a direction',
    body: 'Preview what a sync would do, then run it. Run it again whenever you like: it only adds what is missing.',
  },
  {
    icon: ListChecks,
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
    a: 'YouTube Music has no public API. MuSync uses the open-source ytmusicapi library with the session of your signed-in browser. That session gives full access to your Google account, so only connect it to a server you run yourself. It is unofficial and can break when YouTube changes something.',
  },
  {
    q: 'Where are my sign-ins kept?',
    a: 'In the database of the MuSync server you use, encrypted. If you self-host, that database is yours.',
  },
  {
    q: 'Is MuSync affiliated with Spotify or YouTube?',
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

function PreviewCandidate({ candidate, chosen }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <AlbumArt src={candidate.thumbnail_url} className="h-10 w-10" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium text-fg">{candidate.title}</p>
        <p className="truncate text-xs text-fg-subtle">{candidate.artists.join(', ')}</p>
      </div>
      <Confidence score={candidate.match_score} className="w-[84px]" />
      <span
        className={cn(
          'hidden h-7 items-center rounded-lg px-2.5 text-xs font-medium sm:inline-flex',
          chosen ? 'bg-inverse text-inverse-fg' : 'border border-line text-fg-muted',
        )}
      >
        Use this
      </span>
    </li>
  )
}

/** The product, running on sample data. Decorative: hidden from assistive tech. */
function ProductPreview() {
  const job = usePreviewJob()
  const sample = REVIEW_TEMPLATES['Paper Planets (Live at Red Rocks)']

  return (
    <div className="relative mx-auto mt-14 max-w-[1000px] sm:mt-16" aria-hidden="true">
      <div className="pointer-events-none absolute -inset-x-6 -top-8 bottom-10 -z-10 rounded-[48px] bg-accent/15 blur-3xl" />
      <div className="overflow-hidden rounded-2xl border border-line bg-canvas shadow-pop">
        <div className="flex h-9 items-center gap-1.5 border-b border-line bg-surface px-4">
          <span className="h-2.5 w-2.5 rounded-full bg-fg/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-fg/15" />
          <span className="h-2.5 w-2.5 rounded-full bg-fg/15" />
        </div>
        <div className="grid gap-4 p-4 text-left sm:p-5 md:grid-cols-[1.1fr_1fr]">
          <LiveSyncCard job={job} staticClock />
          <Card className="overflow-hidden">
            <div className="border-b border-line px-4 py-3.5">
              <p className="flex items-center gap-2 text-xs text-fg-subtle">
                <ServiceIcon service="spotify" className="h-3.5 w-3.5" title="" />
                Needs your call · in Late Night Drive
              </p>
              <p className="mt-1.5 truncate text-sm font-semibold text-fg">Paper Planets (Live at Red Rocks)</p>
              <p className="truncate text-[13px] text-fg-muted">{sample.artist_names}</p>
            </div>
            <ul className="divide-y divide-line">
              {sample.candidates.slice(0, 3).map((candidate, index) => (
                <PreviewCandidate key={candidate.videoId} candidate={candidate} chosen={index === 0} />
              ))}
            </ul>
          </Card>
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-fg-subtle">Made-up tracks, real interface. The demo runs these same screens.</p>
    </div>
  )
}

function ScoreFigure() {
  const summary = SIGNALS.map((signal) => `${signal.name} ${signal.share}%`).join(', ')
  return (
    <Card as="figure" className="m-0 p-5 sm:p-6">
      <figcaption className="text-[15px] font-semibold tracking-tight text-fg">What goes into a score</figcaption>
      <div className="mt-4 flex h-2 gap-0.5" role="img" aria-label={`Share of the score: ${summary}.`}>
        {SIGNALS.map((signal) => (
          <span
            key={signal.name}
            title={`${signal.name}: ${signal.share}%`}
            className={cn('h-full rounded-full', signal.color)}
            style={{ width: `${signal.share}%` }}
          />
        ))}
      </div>
      <dl className="mt-5 space-y-3.5">
        {SIGNALS.map((signal) => (
          <div key={signal.name} className="grid grid-cols-[auto_1fr_auto] items-baseline gap-x-3">
            <span className={cn('h-2.5 w-2.5 translate-y-px rounded-[3px]', signal.color)} aria-hidden="true" />
            <dt className="text-sm font-medium text-fg">{signal.name}</dt>
            <dd className="tnum font-mono text-[13px] text-fg">{signal.share}%</dd>
            <dd className="col-start-2 col-end-4 mt-0.5 text-[13px] text-fg-subtle">{signal.note}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-5 border-t border-line pt-4 text-xs text-fg-subtle">
        Weights when the album and length are both known. They shift towards title and artist when one is missing.
      </p>
    </Card>
  )
}

function SectionIntro({ eyebrow, title, children, className }) {
  return (
    <div className={cn('max-w-[620px]', className)}>
      <Eyebrow>{eyebrow}</Eyebrow>
      <h2 className="mt-3 text-balance text-[28px] font-semibold leading-[1.12] tracking-[-0.025em] text-fg sm:text-[34px]">{title}</h2>
      {children && <p className="mt-4 text-base leading-relaxed text-fg-muted">{children}</p>}
    </div>
  )
}

const NAV = [
  { href: '#how', label: 'How it works' },
  { href: '#matching', label: 'Matching' },
  { href: '#self-host', label: 'Self-host' },
  { href: '#faq', label: 'FAQ' },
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

  return (
    <div className="relative isolate min-h-dvh overflow-x-clip bg-canvas text-fg">
      <header className="sticky top-0 z-40 border-b border-line/70 bg-canvas/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1120px] items-center gap-3 px-5 sm:px-8">
          <a href="#top" aria-label="MuSync home" className="rounded-md">
            <Logo markClassName="h-6 w-6" />
          </a>
          <nav aria-label="Sections" className="ml-6 hidden items-center gap-1 md:flex">
            {NAV.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="rounded-md px-2.5 py-1.5 text-[13.5px] text-fg-muted transition-colors hover:text-fg"
              >
                {item.label}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-1.5">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer"
              aria-label="MuSync on GitHub (opens in a new tab)"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
            >
              <GitHubIcon className="h-[18px] w-[18px]" />
            </a>
            <ThemeToggle />
            <Button variant="primary" size="sm" onClick={primaryAction} className="ml-1.5">
              {demoSite ? 'Open the demo' : 'Sign in'}
            </Button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero */}
        <section className="relative px-5 pb-20 pt-16 text-center sm:px-8 sm:pb-28 sm:pt-24">
          <div
            className="bg-grid pointer-events-none absolute inset-x-0 top-0 -z-10 h-[560px] [mask-image:radial-gradient(ellipse_65%_60%_at_50%_0%,black,transparent)]"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute left-1/2 top-[-220px] -z-10 h-[420px] w-[min(860px,100%)] -translate-x-1/2 rounded-full bg-accent/20 blur-[110px]"
            aria-hidden="true"
          />

          <p className="inline-flex h-7 items-center gap-2 rounded-full border border-line bg-surface px-3 text-xs font-medium text-fg-muted">
            <span className="h-1.5 w-1.5 rounded-full bg-success" aria-hidden="true" />
            Open source · GPL-3.0
          </p>
          <h1 className="mx-auto mt-6 max-w-[820px] text-[33px] font-semibold leading-[1.06] tracking-[-0.035em] text-fg sm:text-[58px] sm:leading-[1.04] lg:text-[66px]">
            <span className="block">One set of playlists.</span>{' '}
            <span className="block">Two music services.</span>
          </h1>
          <p className="mx-auto mt-6 max-w-[600px] text-pretty text-[17px] leading-relaxed text-fg-muted">
            MuSync copies your playlists between Spotify and YouTube Music. It scores every match, adds the ones it is sure
            of, and asks you about the rest.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <Button variant="primary" size="lg" onClick={primaryAction}>
              {primaryLabel}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
            {demoSite ? (
              <Button variant="secondary" size="lg" href={REPO_URL} target="_blank" rel="noreferrer">
                <GitHubIcon />
                View the source
              </Button>
            ) : (
              <Button variant="secondary" size="lg" onClick={onTryDemo}>
                Try the demo
              </Button>
            )}
          </div>
          <p className="mt-4 text-[13px] text-fg-subtle">
            {demoSite
              ? 'The demo runs in your browser on made-up tracks. No account needed.'
              : 'The demo needs no account and runs entirely in your browser.'}
          </p>

          <ProductPreview />
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-20 border-t border-line px-5 py-20 sm:px-8 sm:py-24">
          <div className="mx-auto max-w-[1120px]">
            <SectionIntro eyebrow="How it works" title="Three steps, then it stays out of your way." />
            <ol className="mt-12 grid gap-5 md:grid-cols-3">
              {STEPS.map((step, index) => (
                <Card as="li" key={step.title} className="p-6">
                  <div className="flex items-center justify-between">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-surface-2 text-fg">
                      <step.icon className="h-[18px] w-[18px]" aria-hidden="true" />
                    </span>
                    <span className="tnum font-mono text-xs text-fg-subtle" aria-hidden="true">
                      0{index + 1}
                    </span>
                  </div>
                  <h3 className="mt-5 text-base font-semibold tracking-tight text-fg">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-fg-muted">{step.body}</p>
                </Card>
              ))}
            </ol>
          </div>
        </section>

        {/* Matching */}
        <section id="matching" className="scroll-mt-20 border-t border-line px-5 py-20 sm:px-8 sm:py-24">
          <div className="mx-auto grid max-w-[1120px] items-start gap-x-16 gap-y-12 lg:grid-cols-[1fr_440px]">
            <div>
              <SectionIntro eyebrow="Matching" title="It would rather ask than guess.">
                When the exact recording is not there, the easy move is to add whatever came back first: a live take, a
                cover, a remix. MuSync scores every candidate instead, and only adds a track on its own at {THRESHOLD}% or
                higher.
              </SectionIntro>
              <ul className="mt-10 space-y-6">
                {RULES.map((rule) => (
                  <li key={rule.title} className="flex gap-4">
                    <span
                      className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/15 text-accent"
                      aria-hidden="true"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </span>
                    <div>
                      <h3 className="text-[15px] font-semibold tracking-tight text-fg">{rule.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-fg-muted">{rule.body}</p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
            <ScoreFigure />
          </div>
        </section>

        {/* Self-host */}
        <section id="self-host" className="scroll-mt-20 border-t border-line px-5 py-20 sm:px-8 sm:py-24">
          <div className="mx-auto grid max-w-[1120px] items-start gap-x-16 gap-y-10 lg:grid-cols-[1fr_440px]">
            <div>
              <SectionIntro eyebrow="Self-host" title="Your server, your sign-ins, your API keys.">
                MuSync is built to run on a machine you control. Your sign-ins stay in your own database, and nobody else
                can use them.
              </SectionIntro>
              <div className="mt-8 flex flex-wrap gap-3">
                <Button variant="primary" href={SETUP_GUIDE_URL} target="_blank" rel="noreferrer">
                  Read the setup guide
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
                <Button variant="secondary" href={REPO_URL} target="_blank" rel="noreferrer">
                  <GitHubIcon />
                  Source on GitHub
                </Button>
              </div>
            </div>
            <Card className="p-5 sm:p-6">
              <h3 className="text-[15px] font-semibold tracking-tight text-fg">What you need</h3>
              <ul className="mt-4 space-y-3">
                {[
                  ['Docker', 'which brings the app, PostgreSQL and Redis up with one command'],
                  ['A Spotify developer app', 'for its client ID and secret'],
                  ['A signed-in browser', 'to connect YouTube Music'],
                ].map(([name, purpose]) => (
                  <li key={name} className="flex gap-3 text-sm">
                    <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                    <span className="text-fg-muted">
                      <span className="font-medium text-fg">{name}</span>, {purpose}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-5 border-t border-line pt-4 font-mono text-xs text-fg-subtle">Flask · Celery · PostgreSQL · Redis · React</p>
            </Card>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="scroll-mt-20 border-t border-line px-5 py-20 sm:px-8 sm:py-24">
          <div className="mx-auto grid max-w-[1120px] items-start gap-x-16 gap-y-10 lg:grid-cols-[1fr_minmax(0,600px)]">
            <SectionIntro eyebrow="FAQ" title="Questions worth asking first." />
            <div className="divide-y divide-line border-y border-line">
              {FAQ.map((item) => (
                <details key={item.q} className="group">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 text-[15px] font-medium text-fg [&::-webkit-details-marker]:hidden">
                    {item.q}
                    <ChevronDown
                      className="h-4 w-4 shrink-0 text-fg-subtle transition-transform duration-200 group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <p className="pb-5 pr-8 text-sm leading-relaxed text-fg-muted">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line px-5 py-10 sm:px-8">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-x-8 gap-y-4">
          <Logo markClassName="h-5 w-5" />
          <p className="text-xs text-fg-subtle">
            GPL-3.0 licensed. Not affiliated with Spotify or YouTube; both names belong to their owners.
          </p>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-[13px] text-fg-muted transition-colors hover:text-fg"
          >
            <GitHubIcon className="h-3.5 w-3.5" />
            GitHub
          </a>
        </div>
      </footer>
    </div>
  )
}
