import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useConvexQuery, useConvexMutation } from '@convex-dev/react-query'
import { api } from 'convex/_generated/api'
import { useRequireAuth } from '@/lib/use-require-auth'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Loader2, Plus, Trash2, ShieldCheck, Sparkles } from 'lucide-react'

export const Route = createFileRoute('/admin')({
  component: AdminPage,
})

function AdminPage() {
  const authed = useRequireAuth()
  const approvedEmails = useConvexQuery(
    api.admin.listApprovedEmails,
    typeof document !== 'undefined' ? {} : 'skip'
  )
  const addApprovedEmail = useConvexMutation(api.admin.addApprovedEmail)
  const removeApprovedEmail = useConvexMutation(api.admin.removeApprovedEmail)

  const [email, setEmail] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!authed) return null

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setAdding(true)
    try {
      await addApprovedEmail({ email })
      setEmail('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setAdding(false)
    }
  }

  const handleRemove = async (email: string) => {
    await removeApprovedEmail({ email })
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/80 backdrop-blur-lg">
        <nav className="mx-auto flex w-full max-w-3xl items-center gap-4 px-4 py-3 sm:py-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-foreground no-underline"
          >
            <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Sparkles className="size-4" />
            </span>
            Talk Planner
          </Link>
          <div className="ml-auto">
            <Link
              to="/dashboard"
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              ← Back to dashboard
            </Link>
          </div>
        </nav>
      </header>

      <div className="mx-auto w-full max-w-3xl px-4 py-10">
        <div className="mb-8">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            <ShieldCheck className="size-3.5" />
            Admin
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Approved users
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Only these emails can use the app. Add friends to let them in.
          </p>
        </div>

        <form
          onSubmit={handleAdd}
          className="mb-6 flex flex-col gap-2 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center"
        >
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="friend@example.com"
            required
            className="min-w-0 flex-1"
          />
          <Button type="submit" disabled={adding} className="shrink-0">
            {adding ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Plus className="size-4" />
            )}
            Add
          </Button>
        </form>

        {error && <p className="mb-4 text-sm font-medium text-destructive">{error}</p>}

        {approvedEmails === undefined ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </div>
        ) : approvedEmails.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center text-sm text-muted-foreground">
            No approved emails yet. Add one above.
          </div>
        ) : (
          <ul className="space-y-2">
            {approvedEmails.map((email) => (
              <li
                key={email}
                className="flex items-center justify-between rounded-xl border border-border bg-card px-4 py-3"
              >
                <span className="text-sm font-medium">{email}</span>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Remove ${email}`}
                  onClick={() => handleRemove(email)}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  )
}