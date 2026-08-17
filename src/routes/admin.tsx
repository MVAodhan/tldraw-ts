import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useConvexQuery, useConvexMutation } from '@convex-dev/react-query'
import { api } from 'convex/_generated/api'
import { useRequireAuth } from '@/lib/use-require-auth'
import { AppHeader } from '@/components/AppHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Loader2, Plus, Trash2, ShieldCheck, Check, X } from 'lucide-react'

export const Route = createFileRoute('/admin')({
  component: AdminPage,
})

function AdminPage() {
  const authed = useRequireAuth()
  const approvedEmails = useConvexQuery(
    api.admin.listApprovedEmails,
    typeof document !== 'undefined' ? {} : 'skip'
  )
  const pendingApprovals = useConvexQuery(
    api.admin.listPendingApprovals,
    typeof document !== 'undefined' ? {} : 'skip'
  )
  const addApprovedEmail = useConvexMutation(api.admin.addApprovedEmail)
  const removeApprovedEmail = useConvexMutation(api.admin.removeApprovedEmail)
  const approveRequest = useConvexMutation(api.admin.approveRequest)
  const denyRequest = useConvexMutation(api.admin.denyRequest)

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
      <AppHeader />

      <div className="mx-auto w-full max-w-6xl px-4 py-10">
        <div className="mb-8">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            <ShieldCheck className="size-3.5" />
            Admin
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Approved users
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Only these emails can create rooms. Add friends to let them in.
          </p>
        </div>

        {/* Pending requests */}
        <section className="mb-8">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-muted-foreground">
            Pending requests
          </h2>
          {pendingApprovals === undefined ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading…
            </div>
          ) : pendingApprovals.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card px-6 py-8 text-center text-sm text-muted-foreground">
              No pending requests.
            </div>
          ) : (
            <ul className="space-y-2">
              {pendingApprovals.map((req) => (
                <li
                  key={req.email}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{req.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{req.email}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Approve ${req.email}`}
                      onClick={() => approveRequest({ email: req.email })}
                      className="text-emerald-600 hover:text-emerald-700"
                    >
                      <Check className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Deny ${req.email}`}
                      onClick={() => denyRequest({ email: req.email })}
                      className="text-muted-foreground hover:text-destructive"
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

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