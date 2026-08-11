import { Link, createFileRoute } from '@tanstack/react-router'
import { useConvexAuth, useAuthActions } from '@convex-dev/auth/react'
import {
  ArrowRight,
  PenLine,
  Users,
  ShieldCheck,
  Sparkles,
  Layers,
  Share2,
  LogOut,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'

export const Route = createFileRoute('/')({ component: App })

const navLinks: (
  | { label: string; href: string }
  | { label: string; to: '/about' }
)[] = [
  { label: 'Features', href: '#features' },
  { label: 'How it works', href: '#how-it-works' },
  { label: 'About', to: '/about' },
]

const features = [
  {
    title: 'Plan talks together',
    desc: 'A shared whiteboard per talk where you and your team sketch, annotate, and arrange ideas before they hit a slide deck.',
    icon: PenLine,
  },
  {
    title: 'Realtime, on Convex',
    desc: 'Collaborative edits flow through Convex reactive queries — no extra sync infra to run or pay for.',
    icon: Users,
  },
  {
    title: 'Private by default',
    desc: 'Rooms are owner-scoped and role-gated. Assets stay private behind short-lived presigned URLs.',
    icon: ShieldCheck,
  },
]

const steps = [
  {
    step: '01',
    title: 'Create a room',
    desc: 'Spin up a named room per talk — one canvas for the whole arc.',
    icon: Layers,
  },
  {
    step: '02',
    title: 'Sketch the arc',
    desc: 'Draw, annotate, and drop notes on the shared canvas. It saves to Convex as you work.',
    icon: PenLine,
  },
  {
    step: '03',
    title: 'Invite your team',
    desc: 'Share the room and collaborate live, with roles that keep edits safe.',
    icon: Share2,
  },
]

function App() {
  const { isAuthenticated } = useConvexAuth()
  const { signOut } = useAuthActions()

  return (
    <main className="min-h-screen bg-background text-foreground">
      {/* Sticky nav */}
      <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur-lg">
        <nav className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3 sm:py-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-foreground no-underline"
          >
            <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="size-4" />
            </span>
            Talk Planner
          </Link>

          <div className="order-3 flex w-full flex-wrap items-center gap-x-5 gap-y-1 pb-1 text-sm font-medium text-muted-foreground sm:order-none sm:w-auto sm:flex-nowrap sm:pb-0">
            {navLinks.map((link) =>
              'to' in link ? (
                <Link
                  to={link.to}
                  key={link.label}
                  className="transition-colors hover:text-foreground"
                >
                  {link.label}
                </Link>
              ) : (
                <a
                  key={link.label}
                  href={link.href}
                  className="transition-colors hover:text-foreground"
                >
                  {link.label}
                </a>
              ),
            )}
          </div>

          <div className="ml-auto hidden items-center gap-2 sm:flex">
            {isAuthenticated ? (
              <>
                <Button
                  render={<Link to="/dashboard" />}
                  variant="default"
                  size="sm"
                >
                  Open dashboard
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => signOut()}
                >
                  <LogOut className="size-4" />
                  Sign out
                </Button>
              </>
            ) : (
              <Button
                render={<a href="/sign-in" />}
                variant="default"
                size="sm"
              >
                Sign in
              </Button>
            )}
          </div>
        </nav>
      </header>

      <div className="mx-auto w-full max-w-6xl px-4 pb-8 pt-10 sm:pt-16">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-2xl border border-border bg-card px-6 py-16 text-center sm:px-10 sm:py-24">
          <div className="pointer-events-none absolute -left-24 -top-28 size-72 rounded-full bg-primary/30 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-28 -right-24 size-72 rounded-full bg-accent/40 blur-3xl" />

          <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-border bg-muted px-3 py-1 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            <Sparkles className="size-3.5 text-primary" />
            Collaborative talk planning
          </p>

          <h1 className="mx-auto mb-6 max-w-3xl text-4xl font-bold leading-[1.05] tracking-tight text-foreground sm:text-6xl">
            Sketch out your next talk,{' '}
            <span className="text-primary">together.</span>
          </h1>

          <p className="mx-auto mb-10 max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
            A collaborative tldraw workspace for planning presentations. Draw,
            annotate, and refine the arc of a talk with your team on a shared
            canvas — saved to Convex, live to everyone.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button render={<Link to="/dashboard" />} size="lg">
              Open your dashboard
              <ArrowRight className="size-4" />
            </Button>
            <Button
              render={<Link to="/about" />}
              variant="secondary"
              size="lg"
            >
              Learn more
            </Button>
          </div>

          <p className="mt-10 text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Powered by Convex · tldraw · TanStack Start
          </p>
        </section>

        {/* Features */}
        <section id="features" className="mt-14">
          <div className="mb-8 text-center">
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              Features
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              Everything you need to plan a talk
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((feature) => (
              <article
                key={feature.title}
                className="group rounded-2xl border border-border bg-card p-6 transition-colors hover:border-primary/40"
              >
                <div className="mb-4 inline-flex size-11 items-center justify-center rounded-xl bg-primary/10 text-primary transition-transform duration-200 group-hover:-translate-y-0.5">
                  <feature.icon className="size-5" />
                </div>
                <h3 className="mb-2 text-base font-semibold text-foreground">
                  {feature.title}
                </h3>
                <p className="m-0 text-sm leading-6 text-muted-foreground">
                  {feature.desc}
                </p>
              </article>
            ))}
          </div>
        </section>

        <Separator className="my-14" />

        {/* How it works */}
        <section id="how-it-works" className="mb-14">
          <div className="mb-8 text-center">
            <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
              How it works
            </p>
            <h2 className="text-3xl font-bold tracking-tight text-foreground sm:text-4xl">
              From blank canvas to a planned talk
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {steps.map((step) => (
              <div
                key={step.step}
                className="rounded-2xl border border-border bg-card p-6"
              >
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-sm font-bold tracking-widest text-primary">
                    {step.step}
                  </span>
                  <step.icon className="size-4 text-muted-foreground" />
                </div>
                <h3 className="mb-2 text-base font-semibold text-foreground">
                  {step.title}
                </h3>
                <p className="m-0 text-sm leading-6 text-muted-foreground">
                  {step.desc}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* CTA band */}
        <section className="flex flex-col items-center gap-5 rounded-2xl border border-border bg-card px-6 py-10 text-center sm:flex-row sm:justify-between sm:text-left">
          <div>
            <h2 className="mb-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              Ready to plan your next talk?
            </h2>
            <p className="m-0 text-sm text-muted-foreground">
              Create a room, invite your team, and start sketching.
            </p>
          </div>
          <Button render={<Link to="/dashboard" />} size="lg" className="shrink-0">
            Open your dashboard
            <ArrowRight className="size-4" />
          </Button>
        </section>

        {/* Footer */}
        <footer className="mt-16 flex flex-col items-center justify-between gap-3 border-t border-border pb-6 pt-8 text-sm text-muted-foreground sm:flex-row">
          <p className="m-0">© {new Date().getFullYear()} Talk Planner.</p>
          <p className="m-0 text-xs font-medium uppercase tracking-widest">
            Built on TanStack Start · Convex · tldraw
          </p>
        </footer>
      </div>
    </main>
  )
}