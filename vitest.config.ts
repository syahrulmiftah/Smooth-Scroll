import { defineConfig } from 'vitest/config'

// Every test here drives a real Chrome. More at once would only slow each other down.
export default defineConfig({ test: { include: ['tests/**/*.test.ts'], maxConcurrency: 4, maxWorkers: 2, testTimeout: 60000, hookTimeout: 30000 } })
