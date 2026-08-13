import { createFileRoute, Link } from '@tanstack/react-router'
import { useConvexQuery } from '@convex-dev/react-query'
import { api } from 'convex/_generated/api'
import { useRequireAuth } from '@/lib/use-require-auth'
import { useConvexTldrawStore } from '@/lib/use-convex-tldraw-store'
import { Canvas } from '@/components/Canvas'
import { SharePanel } from '@/components/SharePanel'
import { Loader2, Sparkles, ArrowLeft, CloudOff } from 'lucide-react'

export const Route = createFileRoute('/project/$id')({
  component: ProjectPage,
})

function ProjectPage() {
  const { id } = Route.useParams()
  const authed = useRequireAuth()
  const project = useConvexQuery(
    api.projects.get,
    typeof document !== 'undefined' ? { id: id as any } : 'skip'
  )

  // The hook borrows a Convex store; it manages the store lifecycle and
  // persistence. The hook handles a still-loading project.
  const tldrawStore = useConvexTldrawStore(project)

  if (!authed) {
    return null
  }

  if (project === undefined) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background text-foreground">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Loading room…
        </div>
      </main>
    )
  }

  if (project === null) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4 text-foreground">
        <div className="text-center">
          <CloudOff className="mx-auto mb-3 size-8 text-muted-foreground" />
          <h1 className="mb-2 text-2xl font-bold tracking-tight">
            Room not found
          </h1>
          <p className="mb-6 text-sm text-muted-foreground">
            This room doesn&apos;t exist or you don&apos;t have access to it.
          </p>
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
          >
            <ArrowLeft className="size-4" />
            Back to rooms
          </Link>
        </div>
      </main>
    )
  }

  return (
    <div className="flex h-screen flex-col bg-background text-foreground">
      {/* Top bar */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-background px-4">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Rooms
        </Link>
        <span className="h-5 w-px bg-border" />
        <span className="inline-flex items-center gap-2 text-sm font-semibold">
          <span className="flex size-6 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Sparkles className="size-3.5" />
          </span>
          {project.name}
        </span>
        <div className="ml-auto">
          <SharePanel project={project} />
        </div>
      </header>

      {/* Canvas */}
      <div className="min-h-0 flex-1">
        <Canvas tldrawStore={tldrawStore} role={project.role} />
      </div>
    </div>
  )
}