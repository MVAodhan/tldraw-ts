import { Link } from '@tanstack/react-router'
import { UserButton, Show, SignInButton } from '@clerk/tanstack-react-start'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useIsAdmin } from '@/lib/use-is-admin'

/**
 * Shared sticky header for the app. Shows the logo, Home link, and —
 * depending on auth state — Dashboard (signed in) and Admin (admins only).
 */
export function AppHeader() {
  const isAdmin = useIsAdmin()

  return (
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
          <Link
            to="/"
            className="transition-colors hover:text-foreground"
            activeProps={{ className: 'text-foreground' }}
          >
            Home
          </Link>
        </div>

        <div className="ml-auto flex items-center gap-2">
          <Show when="signed-in">
            <Button
              render={<Link to="/dashboard" />}
              variant="ghost"
              size="sm"
            >
              Dashboard
            </Button>
            {isAdmin && (
              <Button
                render={<Link to="/admin" />}
                variant="ghost"
                size="sm"
              >
                Admin
              </Button>
            )}
            <UserButton />
          </Show>
          <Show when="signed-out">
            <SignInButton>
              <Button variant="default" size="sm">
                Sign in
              </Button>
            </SignInButton>
          </Show>
        </div>
      </nav>
    </header>
  )
}