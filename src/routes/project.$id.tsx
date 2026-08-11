import { createFileRoute } from '@tanstack/react-router'
import { Tldraw } from 'tldraw'
import 'tldraw/tldraw.css'
import { useRequireAuth } from '@/lib/use-require-auth'


export const Route = createFileRoute('/project/$id')({
  component: ProjectPage,
})

function ProjectPage() {
  const { id } = Route.useParams()
  const authed = useRequireAuth()

  if (!authed) {
    return null
  }

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
				<Tldraw />
			</div>
  )
}
