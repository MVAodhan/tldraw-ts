import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useConvexQuery, useConvexMutation } from '@convex-dev/react-query'
import { api } from 'convex/_generated/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Loader2,
  Link2,
  CheckCircle2,
  XCircle,
  Clock,
  ExternalLink,
  Image as ImageIcon,
  ArrowLeft,
  Camera,
  Check,
  X,
  Trash2,
} from 'lucide-react'

/**
 * Scrape page at /project/$id/scrape.
 *
 * Users with scrape permission paste a URL, the mutation schedules a Firecrawl
 * screenshot action, and the page polls for the result. Users without
 * permission see a "request access" flow; the project owner sees pending
 * requests to approve.
 */
export const Route = createFileRoute('/project/$id/scrape')({
  component: ScrapePage,
})

function ScrapePage() {
  const { id } = Route.useParams()
  const project = useConvexQuery(
    api.projects.get,
    typeof document !== 'undefined' ? { id: id as any } : 'skip'
  )
  const canScrape = useConvexQuery(
    api.scrapes.canScrapeQuery,
    typeof document !== 'undefined' ? { projectId: id as any } : 'skip'
  )
  const hasPending = useConvexQuery(
    api.scrapes.hasPendingScrapeRequest,
    typeof document !== 'undefined' ? { projectId: id as any } : 'skip'
  )

  const isOwner = project?.role === 'owner'

  // Loading state: the project query resolves first, then the permission query.
  if (project === undefined || canScrape === undefined || hasPending === undefined) {
    return (
      <main className="flex h-full flex-1 items-center justify-center bg-background text-foreground">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </main>
    )
  }

  if (project === null) {
    return (
      <main className="flex h-full flex-1 items-center justify-center bg-background text-foreground">
        <p className="text-sm text-muted-foreground">Room not found.</p>
      </main>
    )
  }

  return (
    <main className="flex min-h-0 flex-1 flex-col">
      <ScrapeHeader id={id} />

      {canScrape ? (
        <ScrapeContent id={id} isOwner={isOwner} />
      ) : (
        <RequestAccess id={id} hasPending={hasPending} />
      )}
    </main>
  )
}

function ScrapeHeader({ id }: { id: string }) {
  return (
    <div className="border-b border-border bg-card px-4 py-4">
      <div className="mx-auto flex max-w-3xl items-center gap-3">
        <Link
          to="/project/$id"
          params={{ id }}
          className="shrink-0 text-muted-foreground hover:text-foreground transition-colors"
          aria-label="Back to canvas"
        >
          <ArrowLeft className="size-4" />
        </Link>
        <h1 className="flex items-center gap-2 text-base font-semibold">
          <Camera className="size-4 text-primary" />
          Article screenshots
        </h1>
      </div>
    </div>
  )
}

/** The normal scrape UI for users with permission. */
function ScrapeContent({ id, isOwner }: { id: string; isOwner: boolean }) {
  const [url, setUrl] = useState('')
  const [scheduling, setScheduling] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const schedule = useConvexMutation(api.scrapes.schedule)
  const scrapes = useConvexQuery(
    api.scrapes.list,
    typeof document !== 'undefined' ? { projectId: id as any } : 'skip'
  )

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)

    const trimmed = url.trim()
    if (!trimmed) {
      setError('Please enter a URL')
      return
    }

    setScheduling(true)
    try {
      await schedule({ projectId: id as any, url: trimmed })
      setUrl('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule scrape')
    } finally {
      setScheduling(false)
    }
  }

  return (
    <>
      {/* URL input bar */}
      <div className="border-b border-border bg-card px-4 pb-4">
        <div className="mx-auto flex max-w-3xl items-center gap-2">
          <form onSubmit={handleSubmit} className="flex flex-1 items-center gap-2">
            <div className="relative flex-1">
              <Link2 className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="url"
                placeholder="Paste an article URL to screenshot…"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                className="pl-9"
                disabled={scheduling}
              />
            </div>
            <Button type="submit" disabled={scheduling || !url.trim()}>
              {scheduling && <Loader2 className="size-4 animate-spin" />}
              Screenshot
            </Button>
          </form>
        </div>
        {error && (
          <p className="mx-auto mt-2 max-w-3xl text-sm text-destructive">{error}</p>
        )}
      </div>

      {isOwner && <PendingRequests id={id} />}
      {isOwner && <ScrapeAccessList id={id} />}

      {/* Screenshot gallery */}
      <div className="flex-1 overflow-auto px-4 py-6">
        <div className="mx-auto max-w-3xl">
          {scrapes === undefined ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="size-5 animate-spin text-muted-foreground" />
            </div>
          ) : scrapes.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center">
              <ImageIcon className="mb-3 size-10 text-muted-foreground/40" />
              <h3 className="mb-1 text-base font-semibold">No screenshots yet</h3>
              <p className="max-w-xs text-sm text-muted-foreground">
                Paste a URL above to capture a full-page screenshot of an article.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <h2 className="text-sm font-semibold uppercase tracking-widest text-muted-foreground">
                Screenshots
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                {scrapes.map((scrape) => (
                  <ScrapeCard key={scrape._id} scrape={scrape} />
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  )
}

/** Shown to users without scrape permission — lets them request access. */
function RequestAccess({ id, hasPending }: { id: string; hasPending: boolean }) {
  const requestScrapePermission = useConvexMutation(
    api.scrapes.requestScrapePermission
  )
  const [requesting, setRequesting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const handleRequest = async () => {
    setRequesting(true)
    setMessage(null)
    try {
      await requestScrapePermission({ projectId: id as any })
      setMessage('Request sent!')
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setRequesting(false)
    }
  }

  return (
    <div className="flex flex-1 items-center justify-center px-4">
      <div className="max-w-sm rounded-2xl border border-border bg-card p-6 text-center">
        <Camera className="mx-auto mb-3 size-8 text-muted-foreground/50" />
        <h2 className="mb-1 text-base font-semibold">Scrape access</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          You don&apos;t have permission to scrape articles in this room yet. Request
          access and the room owner can approve it.
        </p>
        {hasPending && message !== 'Request sent!' ? (
          <p className="text-sm text-amber-600">
            You already have a pending request for this room.
          </p>
        ) : message === 'Request sent!' ? (
          <p className="text-sm text-emerald-600">Request sent!</p>
        ) : (
          <Button
            onClick={handleRequest}
            disabled={requesting}
            className="w-full"
          >
            {requesting && <Loader2 className="size-4 animate-spin" />}
            Request access
          </Button>
        )}
      </div>
    </div>
  )
}

/** Owner-only: approve/deny pending scrape-access requests. */
function PendingRequests({ id }: { id: string }) {
  const requests = useConvexQuery(
    api.scrapes.listScrapePermissionRequests,
    typeof document !== 'undefined' ? { projectId: id as any } : 'skip'
  )
  const approve = useConvexMutation(api.scrapes.approveScrapeRequest)
  const deny = useConvexMutation(api.scrapes.denyScrapeRequest)

  if (requests === undefined || requests.length === 0) {
    return null
  }

  return (
    <div className="border-b border-border bg-card px-4 py-4">
      <div className="mx-auto max-w-3xl">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-muted-foreground">
          Scrape-access requests
        </h2>
        <ul className="space-y-2">
          {requests.map((req) => (
            <li
              key={req._id}
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{req.name}</p>
                <p className="truncate text-xs text-muted-foreground">{req.email}</p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Approve ${req.name}`}
                  onClick={() => approve({ projectId: id as any, requestId: req._id })}
                  className="text-emerald-600 hover:text-emerald-700"
                >
                  <Check className="size-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Deny ${req.name}`}
                  onClick={() => deny({ projectId: id as any, requestId: req._id })}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="size-4" />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

/** Owner-only: list granted scrape permissions with revoke buttons. */
function ScrapeAccessList({ id }: { id: string }) {
  const perms = useConvexQuery(
    api.scrapes.listScrapePermissions,
    typeof document !== 'undefined' ? { projectId: id as any } : 'skip'
  )
  const revoke = useConvexMutation(api.scrapes.revokeScrapePermission)

  if (perms === undefined || perms.length === 0) {
    return null
  }

  return (
    <div className="border-b border-border bg-card px-4 py-4">
      <div className="mx-auto max-w-3xl">
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-muted-foreground">
          Who can scrape
        </h2>
        <ul className="space-y-2">
          {perms.map((perm) => (
            <li
              key={perm.userId}
              className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-4 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{perm.name}</p>
                <p className="truncate text-xs text-muted-foreground">{perm.email}</p>
              </div>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Revoke scrape access for ${perm.name}`}
                onClick={() =>
                  revoke({ projectId: id as any, userId: perm.userId })
                }
                className="text-muted-foreground hover:text-destructive"
              >
                <Trash2 className="size-4" />
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}

function ScrapeCard({
  scrape,
}: {
  scrape: {
    _id: string
    url: string
    status: string
    screenshotUrl?: string
    storageUrl?: string | null
    title?: string
    error?: string
    createdAt: number
  }
}) {
  const statusIcon = {
    scheduled: <Clock className="size-4 text-amber-500" />,
    running: <Loader2 className="size-4 animate-spin text-blue-500" />,
    completed: <CheckCircle2 className="size-4 text-emerald-500" />,
    failed: <XCircle className="size-4 text-destructive" />,
  }[scrape.status]

  const statusLabel = {
    scheduled: 'Queued',
    running: 'Capturing…',
    completed: 'Ready',
    failed: 'Failed',
  }[scrape.status]

  // Prefer the persistent Convex storage URL; fall back to the (expiring)
  // Firecrawl URL if storage hasn't resolved yet.
  const displayUrl = scrape.storageUrl ?? scrape.screenshotUrl

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-card">
      {scrape.status === 'completed' && displayUrl ? (
        <a
          href={displayUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="block"
        >
          <img
            src={displayUrl}
            alt={scrape.title ?? scrape.url}
            className="w-full border-b border-border object-cover"
            style={{ maxHeight: 200 }}
            loading="lazy"
          />
        </a>
      ) : scrape.status === 'failed' ? (
        <div className="flex items-center justify-center bg-muted/30 py-12">
          <XCircle className="size-8 text-destructive/40" />
        </div>
      ) : (
        <div className="flex items-center justify-center bg-muted/30 py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground/40" />
        </div>
      )}

      <div className="p-3">
        <div className="mb-1 flex items-center gap-1.5">
          {statusIcon}
          <span className="text-xs font-medium text-muted-foreground">
            {statusLabel}
          </span>
        </div>

        {scrape.title && (
          <p className="mb-1 text-sm font-medium leading-snug">{scrape.title}</p>
        )}

        <a
          href={scrape.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <ExternalLink className="size-3" />
          <span className="truncate">{new URL(scrape.url).hostname}</span>
        </a>

        {scrape.error && <p className="mt-1 text-xs text-destructive">{scrape.error}</p>}

        <p className="mt-2 text-[10px] text-muted-foreground/60">
          {new Date(scrape.createdAt).toLocaleString()}
        </p>
      </div>
    </div>
  )
}