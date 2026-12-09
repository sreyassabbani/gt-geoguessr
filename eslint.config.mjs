import { defineConfig, globalIgnores } from 'eslint/config'
import { tanstackConfig } from '@tanstack/eslint-config'
import convexPlugin from '@convex-dev/eslint-plugin'

export default defineConfig([
  ...tanstackConfig,
  ...convexPlugin.configs.recommended,
  // src/components/ui is vendored from shadcn/mapcn; keep it diffable against upstream.
  globalIgnores([
    'convex/_generated',
    'src/components/ui',
    'dist',
    '.output',
    '.vercel',
    '.nitro',
    '.tanstack',
  ]),
])
