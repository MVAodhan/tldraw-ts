import { createFileRoute } from '@tanstack/react-router'
import { useConvexQuery } from '@convex-dev/react-query'
import { api } from 'convex/_generated/api'
import { useIsApproved } from '@/lib/use-is-approved'
import { useConvexTldrawStore } from '@/lib/use-convex-tldraw-store'
import { Canvas } from '@/components/Canvas'

/**
 * The main canvas view for a project. Rendered at /project/$id/ (index).
 */
export const Route = createFileRoute('/project/$id/')({
  component: ProjectCanvasPage,
})

function ProjectCanvasPage() {
  const { id } = Route.useParams()
  const approved = useIsApproved()
  const project = useConvexQuery(
    api.projects.get,
    typeof document !== 'undefined' ? { id: id as any } : 'skip'
  )

  const tldrawStore = useConvexTldrawStore(project)

  // Pass the id param directly (it's always available from the URL even
  // during SSR/before the project query resolves).
  return (
    <div className="min-h-0 flex-1">
      <Canvas
        projectId={id as any}
        tldrawStore={tldrawStore}
        role={project?.role ?? 'viewer'}
        drawOnly={approved === false}
      />
    </div>
  )
}