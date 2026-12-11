import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@shared': resolve('src/shared') } },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // One file at a time. The thousand-mark insert occupies a Windows runner long
    // enough to push unrelated 5 second tests over their limit when files overlap.
    fileParallelism: false
  }
})
