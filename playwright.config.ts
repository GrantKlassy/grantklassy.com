import { defineConfig } from '@playwright/test'

const baseURL = 'http://127.0.0.1:4192'

export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 12_000 },
  use: { baseURL, screenshot: 'only-on-failure' },
  webServer: { command: 'npm run preview -- --host 127.0.0.1 --port 4192 --strictPort', url: baseURL },
  projects: [
    {
      name: 'chromium',
      use: {
        browserName: 'chromium',
        viewport: { width: 1080, height: 720 },
        launchOptions: {
          // Exercise actual WebGPU pipelines on GPU-less CI runners with SwiftShader.
          args: [
            '--enable-unsafe-webgpu',
            '--enable-unsafe-swiftshader',
            '--use-angle=swiftshader',
            '--enable-features=Vulkan',
            '--use-vulkan=swiftshader',
          ],
        },
      },
    },
    {
      name: 'mobile-webkit',
      grep: /@mobile/,
      use: { browserName: 'webkit', isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } },
    },
  ],
})
