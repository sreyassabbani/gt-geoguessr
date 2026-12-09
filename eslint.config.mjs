import { defineConfig, globalIgnores } from 'eslint/config'
import { tanstackConfig } from '@tanstack/eslint-config'
import convexPlugin from '@convex-dev/eslint-plugin'

export default defineConfig([
  ...tanstackConfig,
  ...convexPlugin.configs.recommended,
  {
    // Scripts parse external API JSON whose declared types are optimistic, so
    // defensive null checks there are intentional.
    files: ['scripts/**'],
    rules: { '@typescript-eslint/no-unnecessary-condition': 'off' },
  },
  // Vendored code (shadcn/mapcn UI, Fluid Functionalism hover): keep it
  // diffable against upstream.
  globalIgnores([
    'convex/_generated',
    'src/components/ui',
    'src/components/fluid-hover-highlight.tsx',
    'src/hooks/use-fluid-hover.ts',
    'dist',
    '.output',
    '.vercel',
    '.nitro',
    '.tanstack',
  ]),
])
