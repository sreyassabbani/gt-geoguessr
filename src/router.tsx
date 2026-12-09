import { createRouter } from '@tanstack/react-router'
import { QueryClient } from '@tanstack/react-query'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { ConvexQueryClient } from '@convex-dev/react-query'
import { ConvexAuthProvider } from '@convex-dev/auth/react'
import { api } from '../convex/_generated/api'
import { routeTree } from './routeTree.gen'

export function getRouter() {
  const convexUrl: string | undefined = import.meta.env['VITE_CONVEX_URL']
  if (!convexUrl) {
    throw new Error(
      'Missing VITE_CONVEX_URL; run `bun run dev` once to configure Convex.',
    )
  }
  const convexQueryClient = new ConvexQueryClient(convexUrl)

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        queryKeyHashFn: convexQueryClient.hashFn(),
        queryFn: convexQueryClient.queryFn(),
      },
    },
  })
  convexQueryClient.connect(queryClient)

  const router = createRouter({
    routeTree,
    defaultPreload: 'intent',
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0, // Let React Query handle all caching
    defaultErrorComponent: ({ error }) => (
      <p>{error instanceof Error ? error.stack : String(error)}</p>
    ),
    defaultNotFoundComponent: () => <p>not found</p>,
    // Convex Auth: tokens in localStorage, refreshed over HTTP. Signed-out
    // players keep working exactly as before with their anonymous playerId.
    Wrap: ({ children }) => (
      <ConvexAuthProvider
        client={convexQueryClient.convexClient}
        api={{
          refreshSession: api.auth.refreshSession,
          signOut: api.auth.signOut,
          isAuthenticated: api.auth.isAuthenticated,
        }}
      >
        {children}
      </ConvexAuthProvider>
    ),
  })
  setupRouterSsrQueryIntegration({ router, queryClient })

  return router
}
