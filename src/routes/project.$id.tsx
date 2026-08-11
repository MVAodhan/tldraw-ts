import { createFileRoute } from '@tanstack/react-router'
import { Tldraw } from 'tldraw'
import 'tldraw/tldraw.css'


export const Route = createFileRoute('/project/$id')({
  component: ProjectPage,
})

function ProjectPage() {
  const { id } = Route.useParams()

  return (
    <div style={{ position: 'fixed', inset: 0 }}>
			<Tldraw />
		</div>
  )
}
