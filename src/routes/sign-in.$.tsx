import { createFileRoute, Link } from '@tanstack/react-router'
import { SignIn, SignUp } from '@clerk/tanstack-react-start'
import { useState } from 'react'
import { Sparkles } from 'lucide-react'
import { Separator } from '@/components/ui/separator'

export const Route = createFileRoute('/sign-in/$')({
  component: SignInPage,
})

function SignInPage() {
  const [mode, setMode] = useState<'signIn' | 'signUp'>('signIn')

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-16 text-foreground">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-3 flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Sparkles className="size-5" />
          </span>
          <h1 className="text-2xl font-bold tracking-tight">
            {mode === 'signIn' ? 'Welcome back' : 'Create your account'}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === 'signIn'
              ? 'Sign in to your Talk Planner workspace.'
              : 'Start planning talks with your team.'}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-6">
          {mode === 'signIn' ? <SignIn /> : <SignUp />}
        </div>

        <Separator className="my-6" />

        <p className="text-center text-sm text-muted-foreground">
          {mode === 'signIn' ? (
            <>
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => setMode('signUp')}
                className="font-medium text-foreground underline-offset-4 hover:underline"
              >
                Sign up
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => setMode('signIn')}
                className="font-medium text-foreground underline-offset-4 hover:underline"
              >
                Sign in
              </button>
            </>
          )}
        </p>

        <p className="mt-6 text-center">
          <Link
            to="/"
            className="text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            ← Back to home
          </Link>
        </p>
      </div>
    </main>
  )
}