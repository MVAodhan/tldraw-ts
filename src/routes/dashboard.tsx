import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useConvexQuery, useConvexMutation } from '@convex-dev/react-query'
import { api } from 'convex/_generated/api'
import type { Doc } from 'convex/_generated/dataModel'
import { useRequireAuth } from '@/lib/use-require-auth'
import { useIsApproved } from '@/lib/use-is-approved'
import { AppHeader } from '@/components/AppHeader'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Plus,
  Loader2,
  Trash2,
  FolderKanban,
  ArrowRight,
} from 'lucide-react'

export const Route = createFileRoute('/dashboard')({
  component: DashboardPage,
})

function DashboardPage() {
  const authed = useRequireAuth()

  if (!authed) {
    return null
  }

  return <Dashboard />
}

function Dashboard() {
  const projects = useConvexQuery(
    api.projects.list,
    typeof document !== 'undefined' ? {} : 'skip'
  )
  const approved = useIsApproved()
  const hasPending = useConvexQuery(
    api.admin.hasPendingApproval,
    typeof document !== 'undefined' ? {} : 'skip'
  )
  const requestApproval = useConvexMutation(api.admin.requestApproval)
  const [requesting, setRequesting] = useState(false)
  const [requestMsg, setRequestMsg] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const createProject = useConvexMutation(api.projects.create)

  const owned = (projects ?? []).filter((p) => p.role === 'owner')
  const shared = (projects ?? []).filter((p) => p.role !== 'owner')

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setCreating(true)
    try {
      await createProject({ name, description: description || undefined })
      setName('')
      setDescription('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong')
    } finally {
      setCreating(false)
    }
  }

  return (
    <main className="min-h-screen bg-background text-foreground">
      <AppHeader />

      <div className="mx-auto w-full max-w-6xl px-4 py-10">
        <div className="mb-8">
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Dashboard
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Your rooms
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            One room per talk. Create a room to start sketching.
          </p>
        </div>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_320px]">
          {/* New project form — only approved users can create rooms */}
          {approved === false ? (
            <div className="order-2 h-fit rounded-2xl border border-border bg-card p-6 lg:order-1">
              <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
                <Plus className="size-4 text-primary" />
                New room
              </h2>
              <p className="text-sm text-muted-foreground">
                You can view rooms you&apos;re invited to, but you need to be
                approved before you can create your own.
              </p>
              <div className="mt-4">
                {hasPending ? (
                  <p className="text-sm font-medium text-muted-foreground">
                    Your request is pending approval.
                  </p>
                ) : (
                  <Button
                    variant="default"
                    size="sm"
                    disabled={requesting}
                    onClick={async () => {
                      setRequestMsg(null)
                      setRequesting(true)
                      try {
                        await requestApproval({})
                        setRequestMsg('Request sent!')
                      } catch (err) {
                        setRequestMsg(
                          err instanceof Error ? err.message : 'Something went wrong'
                        )
                      } finally {
                        setRequesting(false)
                      }
                    }}
                  >
                    {requesting && <Loader2 className="size-4 animate-spin" />}
                    Request access
                  </Button>
                )}
                {requestMsg && (
                  <p className="mt-2 text-sm font-medium text-muted-foreground">
                    {requestMsg}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleCreate}
              className="order-2 h-fit rounded-2xl border border-border bg-card p-6 lg:order-1"
            >
              <h2 className="mb-4 flex items-center gap-2 text-base font-semibold">
                <Plus className="size-4 text-primary" />
                New room
              </h2>
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <label
                    htmlFor="name"
                    className="text-sm font-medium text-foreground"
                  >
                    Name
                  </label>
                  <Input
                    id="name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Q3 All-hands kickoff"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor="description"
                    className="text-sm font-medium text-foreground"
                  >
                    Description <span className="text-muted-foreground">(optional)</span>
                  </label>
                  <Textarea
                    id="description"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="What's this talk about?"
                    rows={3}
                  />
                </div>
                {error && (
                  <p className="text-sm font-medium text-destructive">{error}</p>
                )}
                <Button type="submit" disabled={creating} className="w-full">
                  {creating && <Loader2 className="size-4 animate-spin" />}
                  Create room
                </Button>
              </div>
            </form>
          )}

          {/* Project list */}
          <div className="order-1 lg:order-2">
            {projects === undefined ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Loading rooms…
              </div>
            ) : owned.length === 0 && shared.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border bg-card px-6 py-16 text-center">
                <FolderKanban className="mb-4 size-10 text-muted-foreground" />
                <h3 className="mb-1 text-base font-semibold">No rooms yet</h3>
                <p className="m-0 max-w-xs text-sm text-muted-foreground">
                  Create your first room on the left to start planning a talk.
                </p>
              </div>
            ) : (
              <div className="flex flex-col gap-8">
                {owned.length > 0 && (
                  <section>
                    <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-muted-foreground">
                      Your rooms
                    </h2>
                    <ul className="space-y-3">
                      {owned.map((project) => (
                        <ProjectCard key={project._id} project={project} />
                      ))}
                    </ul>
                  </section>
                )}

                {shared.length > 0 && (
                  <section>
                    <h2 className="mb-3 text-sm font-semibold uppercase tracking-widest text-muted-foreground">
                      Shared with me
                    </h2>
                    <ul className="space-y-3">
                      {shared.map((project) => (
                        <ProjectCard key={project._id} project={project} />
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  )
}

function ProjectCard({ project }: { project: Doc<'projects'> & { role: string } }) {
  const removeProject = useConvexMutation(api.projects.remove)
  const [removing, setRemoving] = useState(false)
  const canDelete = project.role === 'owner'

  const handleRemove = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!window.confirm(`Delete "${project.name}"? This cannot be undone.`)) {
      return
    }
    setRemoving(true)
    try {
      await removeProject({ id: project._id })
    } finally {
      setRemoving(false)
    }
  }

  return (
    <li>
      <Link
        to="/project/$id"
        params={{ id: project._id }}
        className="group flex items-start gap-4 rounded-2xl border border-border bg-card p-5 transition-colors hover:border-primary/40"
      >
        <div className="min-w-0 flex-1">
          <h3 className="mb-1 truncate text-base font-semibold text-foreground">
            {project.name}
          </h3>
          {project.description ? (
            <p className="m-0 line-clamp-2 text-sm text-muted-foreground">
              {project.description}
            </p>
          ) : (
            <p className="m-0 text-sm text-muted-foreground/60">No description</p>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            {project.role === 'owner' ? 'Owner' : 'Shared'} · Updated{' '}
            {new Date(project.updatedAt).toLocaleString()}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {canDelete && (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Delete ${project.name}`}
              disabled={removing}
              onClick={handleRemove}
              className="text-muted-foreground hover:text-destructive"
            >
              {removing ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
            </Button>
          )}
          <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </div>
      </Link>
    </li>
  )
}
