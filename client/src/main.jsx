import { BrowserRouter, Route, Routes, Link } from 'react-router-dom'
import React, { useLayoutEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ArrowUpRight,
  ArrowRight,
  ShieldCheck,
  GitBranch,
  Activity,
  RotateCcw,
  Check,
} from 'lucide-react'
import gsap from 'gsap'
import toast, { Toaster } from 'react-hot-toast'
import '@fontsource-variable/inter'
import preview from '../../docs/screenshots/overview.png'
import './style.css'

const Client = React.lazy(() => import('./Client'))
const repository = 'https://github.com/Tharunkunamalla/DeployGaurd'
const demo = import.meta.env.MODE === 'demo'
const steps = [
  ['Check passed', 'The endpoint returned the expected HTTP 200.'],
  ['First failure', 'HTTP 503 starts a failure streak.'],
  ['Second failure', 'One more failed check will open an incident.'],
  ['Incident opened', 'Three failures in a row. Check upstream service logs.'],
  ['Service recovered', 'HTTP 200 resolves the incident and resets the streak.'],
]

function Walkthrough() {
  const [step, setStep] = useState(0)
  const panel = useRef(null)
  useLayoutEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const animation = gsap.from(panel.current.querySelectorAll('.reveal'), {
      y: 7,
      opacity: 0,
      duration: 0.32,
      stagger: 0.05,
    })
    return () => animation.revert()
  }, [step])

  function advance() {
    const next = (step + 1) % steps.length
    setStep(next)
    if (next >= 3) toast(steps[next][0], { id: 'incident', icon: next === 3 ? '⚠' : <Check /> })
    else toast.dismiss('incident')
  }

  return (
    <section ref={panel} className="panel" aria-label="Simulated incident">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2">
          <Activity size={18} color="coral" /> Incident walkthrough
        </span>
        <small>Simulation</small>
      </div>
      <div className="grid grid-cols-5 gap-2 my-9" aria-label="Example responses">
        {steps.map(([name], i) => (
          <div key={name} className={'sample ' + (i > step ? '' : 'done')}>
            {i <= step ? (i === 0 || i === 4 ? '200' : '503') : '–'}
          </div>
        ))}
      </div>
      <div aria-live="polite" className="min-h-32">
        <small>Check 0{step + 1} / 05</small>
        <h2 className="reveal">{steps[step][0]}</h2>
        <p className="reveal">{steps[step][1]}</p>
      </div>
      <button onClick={advance}>
        {step === 4 ? (
          <>
            Restart <RotateCcw size={16} />
          </>
        ) : (
          <>
            Next check <ArrowRight size={16} />
          </>
        )}
      </button>
    </section>
  )
}

function App() {
  React.useEffect(() => {
    if (demo) return
    // Start a sleeping API while the visitor explores the landing page.
    fetch('/api/health', { cache: 'no-store', signal: AbortSignal.timeout(60000) }).catch(() => {})
  }, [])
  return (
    <main>
      <header className="flex justify-between items-center py-6 border-b border-white/10">
        <strong className="flex items-center gap-2 text-xl tracking-tight">
          <ShieldCheck color="#ff742e" />
          DeployGuard
        </strong>
        <div className="tools">
          <a className="repo" href={repository}>
            <GitBranch size={16} /> GitHub <ArrowUpRight size={15} />
          </a>
          {demo ? (
            <a href={repository + '#docker-quick-start'}>Run locally</a>
          ) : (
            <Link to="/login">Sign in</Link>
          )}
        </div>
      </header>
      <div className="grid lg:grid-cols-[1.2fr_1fr] gap-14 items-center py-16 lg:py-28">
        <div>
          <small>
            {demo
              ? 'Interactive demo / Simulated checks'
              : 'Application monitoring / Deployment intelligence'}
          </small>
          <h1>
            Deploy confidently.
            <br />
            Monitor continuously.
            <br />
            <em>Resolve faster.</em>
          </h1>
          <p className="max-w-md">
            See how DeployGuard groups failed HTTP checks into one incident and tracks recovery.
          </p>
          <div className="tools mt-8">
            {demo ? (
              <a className="primary" href="#dashboard">
                View dashboard <ArrowRight size={16} />
              </a>
            ) : (
              <Link className="primary" to="/register">
                Get started <ArrowRight size={16} />
              </Link>
            )}
            <a href={repository + '/blob/main/docs/ARCHITECTURE.md'}>
              Explore the architecture <ArrowUpRight size={17} />
            </a>
          </div>
        </div>
        <Walkthrough />
      </div>
      <section
        aria-label="Features"
        className="grid md:grid-cols-3 gap-10 border-t border-white/10 py-10"
      >
        {[
          ['HTTP checks', 'Compare each response with the status and latency you expect.'],
          ['Incident timeline', 'Track failures from the first missed check through recovery.'],
          ['GitHub Actions', 'Look for deployments near an outage to guide your investigation.'],
        ].map(([title, detail], i) => (
          <article key={title}>
            <small>0{i + 1}</small>
            <h3>{title}</h3>
            <p>{detail}</p>
          </article>
        ))}
      </section>
      <section
        id="dashboard"
        className="grid lg:grid-cols-[1fr_1.6fr] gap-10 items-center py-16 border-t border-white/10"
      >
        <div>
          <small>How it works</small>
          <h2>From first check to recovery</h2>
          <ol className="grid gap-5 my-6">
            <li>
              <h3>Add your endpoint</h3>
              <p>Choose a public URL, the HTTP status you expect and how often to check it.</p>
            </li>
            <li>
              <h3>Investigate a failure</h3>
              <p>
                Three consecutive failures open one incident. Compare its timeline with GitHub
                releases and record your findings.
              </p>
            </li>
            <li>
              <h3>Confirm recovery</h3>
              <p>
                The next expected response resolves the incident. Review downtime, availability and
                P95 latency in the dashboard.
              </p>
            </li>
          </ol>
          {demo ? (
            <a className="primary" href={repository + '/blob/main/docs/screenshots/recovery.png'}>
              View recovery timeline <ArrowUpRight size={16} />
            </a>
          ) : (
            <Link className="primary" to="/register">
              Create a workspace <ArrowRight size={16} />
            </Link>
          )}
        </div>
        <figure className="min-w-0">
          <a
            href={preview}
            target="_blank"
            rel="noreferrer"
            aria-label="Open full dashboard screenshot"
          >
            <img
              src={preview}
              loading="lazy"
              width="1440"
              height="1060"
              className="rounded-xl border border-white/10"
              alt="Example dashboard showing latency, availability and a resolved status mismatch"
            />
          </a>
          <figcaption className="mt-3 text-sm text-neutral-400">
            Demo workspace · One monitor deliberately expected HTTP 204 from a page returning 200.
          </figcaption>
        </figure>
      </section>
      <footer className="flex items-center justify-between flex-wrap gap-4 border-t border-white/10 py-8 text-neutral-400">
        <span>DeployGuard · React, Node.js, MongoDB and Socket.IO</span>
        <div className="tools">
          <a href={repository + '/blob/main/docs/API.md'}>API guide</a>
          <a href={repository + '#github-integration'}>GitHub setup</a>
        </div>
      </footer>
    </main>
  )
}

createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <React.Suspense fallback={<div className="skeleton" />}>
      <Routes>
        <Route path="/" element={<App />} />
        <Route path="*" element={demo ? <App /> : <Client />} />
      </Routes>
    </React.Suspense>
    <Toaster toastOptions={{ style: { background: '#242424', color: 'white' } }} />
  </BrowserRouter>,
)
