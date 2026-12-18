import { expect, test, type Page } from '@playwright/test'
import sharp from 'sharp'
import { groups, keys, parameters, storageKey, type Settings } from '../src/constants/tuning'

async function seedSettings(page: Page, values: Partial<Settings>) {
  await page.addInitScript(({ key, values }) => localStorage.setItem(key, JSON.stringify(values)), {
    key: storageKey,
    values,
  })
}

// Picking a specific letter requires a stationary target in the gesture tests.
const stillLetters = { impulse: 0, drift: 0, count: 0 }

async function frame(page: Page) {
  return sharp(await page.screenshot())
    .removeAlpha()
    .raw()
    .toBuffer()
}

// The browser bars are outside Playwright screenshots. Check the layers
// Safari can sample behind the canvas, as well as the browser theme hint.
async function expectPageBackground(page: Page, color: string) {
  for (const selector of ['html', 'body', '#root']) {
    await expect(page.locator(selector)).toHaveCSS('background-color', color)
  }
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', color)
}

async function expectMobileEdges(page: Page) {
  const { width, height } = page.viewportSize()!
  const x = Math.floor(width / 2)
  const pixels = await frame(page)
  for (const [side, y] of [
    ['top', 4],
    ['bottom', height - 4],
  ] as const) {
    const edge = page.locator('.browser-edge.' + side)
    await expect(edge).toHaveCSS('position', 'fixed')
    await expect(edge).toHaveCSS('background-color', 'rgb(6, 7, 12)')
    const box = (await edge.boundingBox())!
    expect(box.width).toBe(width)
    expect(box.height).toBeGreaterThan(10)
    expect(box.y).toBeLessThanOrEqual(y)
    expect(box.y + box.height).toBeGreaterThan(y)
    const offset = 3 * (y * width + x)
    expect([...pixels.subarray(offset, offset + 3)]).toEqual([6, 7, 12])
    expect(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.tagName, [x, y] as const)).toBe(
      'CANVAS',
    )
  }
}

async function ink(page: Page) {
  // Measure the blue word at rest and bright letters against the burst background.
  const { width, height } = page.viewportSize()!
  const pixels = await sharp(await page.screenshot())
    .resize(width, height)
    .removeAlpha()
    .raw()
    .toBuffer()
  const darkBackdrop = Math.min(pixels[0]!, pixels[(width - 1) * 3]!) < 96
  let area = 0,
    left = width,
    right = 0,
    top = height
  for (let y = 0; y < height * 0.76; y++) {
    for (let x = 0; x < width; x++) {
      const red = pixels[(width * y + x) * 3]!
      if (darkBackdrop ? red > 128 : red < 96) {
        area++
        left = Math.min(x, left)
        right = Math.max(x, right)
        top = Math.min(y, top)
      }
    }
  }
  return { area, top, width: right - left }
}

test('one visible canvas renders the front view, the playground and the return @mobile', async ({
  page,
  isMobile,
}) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.goto('/')
  const root = page.locator('[data-ready]')
  await expect(root).toHaveAttribute('data-ready', 'true')
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute('content', /viewport-fit=cover/)
  await expectPageBackground(page, 'rgb(255, 255, 255)')
  const canvas = page.locator('canvas')
  await expect(canvas).toBeVisible()
  const initialCanvas = await canvas.elementHandle()
  await expect(page.locator('main')).toHaveText('')
  await expect.poll(async () => (await ink(page)).width).toBeGreaterThan(155)
  const reference = await frame(page)
  const { width, height } = page.viewportSize()!
  let letterPixels = 0,
    underlinePixels = 0,
    outside = 0,
    wrongColor = 0
  for (let i = 0; i < reference.length; i += 3) {
    // Antialiased edges blend pure blue with white.
    if (reference[i] !== reference[i + 1] || reference[i + 2] !== 255) wrongColor++
    if (reference[i] === 255) continue
    const y = Math.floor(i / 3 / width) - height / 2
    if (Math.abs(((i / 3) % width) - width / 2) > 81 || y < -15 || y > 18) outside++
    if (reference[i]! >= 96) continue
    if (y >= 15) underlinePixels++
    else letterPixels++
  }
  expect(letterPixels).toBeGreaterThan(750)
  expect(underlinePixels).toBeGreaterThan(300)
  expect({ wrongColor, outside }).toEqual({ wrongColor: 0, outside: 0 })
  await page.mouse.move(63, 153)
  if (!isMobile) await page.mouse.wheel(0, -150)
  expect((await frame(page)).equals(reference)).toBe(true)
  if (isMobile) await page.touchscreen.tap(width / 2, height / 2)
  else await page.mouse.click(width / 2, height / 2)
  await expect(page.locator('canvas')).toBeVisible()
  if (!isMobile) await expect(root).toHaveAttribute('data-backend', 'WebGPU')
  await expect.poll(async () => (await ink(page)).width).toBeGreaterThan(width * 0.52)
  await expect.poll(async () => (await frame(page))[0]).toBeLessThan(45)
  await expectPageBackground(page, 'rgb(6, 7, 12)')
  const toggle = page.getByRole('button', { name: 'Debug settings' })
  await expect(page.getByRole('button')).toHaveCount(1)
  await expect(page.getByRole('slider')).toHaveCount(0)
  await expect(page.locator('main')).toHaveText('')
  await expect(toggle).toBeInViewport()
  if (isMobile) await toggle.tap()
  else await toggle.click()
  const panel = page.getByRole('region', { name: 'Scene settings' })
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')
  await panel.getByRole('button', { name: 'Reset view' }).click()
  await panel.getByRole('button', { name: 'Timing' }).click()
  const speed = panel.getByRole('slider', { name: 'Simulation speed' })
  await speed.press('Home')
  await expect(speed).toHaveValue('0.05')
  await panel.getByRole('button', { name: 'Burst' }).click()
  await toggle.click()
  await expect(page.getByRole('button')).toHaveCount(1)
  if (isMobile) {
    await expectMobileEdges(page)
    await page.setViewportSize({ width: 844, height: 390 })
    await expect(toggle).toBeInViewport()
    await expectMobileEdges(page)
    await page.touchscreen.tap(380, 80)
    await page.setViewportSize({ width: 390, height: 844 })
  }
  await toggle.click()
  await panel.getByRole('button', { name: 'Front', exact: true }).click()
  await panel.getByRole('button', { name: 'Close settings' }).click()
  await expect(toggle).toHaveCount(0)
  await expectPageBackground(page, 'rgb(255, 255, 255)')
  await expect(canvas).toBeVisible()
  expect(await initialCanvas!.evaluate(el => el === document.querySelector('canvas'))).toBe(true)
  await expect.poll(async () => (await frame(page)).equals(reference)).toBe(true)
  expect(errors).toEqual([])
})

test('three seconds without clicking start a one-second return even with pointer movement @mobile', async ({
  page,
  isMobile,
}) => {
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  await expect(page.locator('[data-ready]')).toHaveAttribute('data-ready', 'true')
  const reference = await frame(page)
  const canvas = page.locator('canvas')
  const tap = () => (isMobile ? page.touchscreen.tap(55, 143) : page.mouse.click(55, 143))
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'))
  await tap()
  await expect(canvas).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('=')
  await page.clock.fastForward(2000)
  await tap()
  await page.clock.fastForward(2000)
  const root = page.locator('[data-ready]')
  await expect(root).toHaveAttribute('data-active', 'true')
  await page.mouse.move(100, 100)
  await page.mouse.down()
  await page.clock.fastForward(6000)
  await expect(root).toHaveAttribute('data-active', 'true')
  await page.mouse.up()
  await page.clock.fastForward(2000)
  await page.mouse.move(160, 130)
  if (!isMobile) await page.mouse.wheel(0, -60)
  await page.keyboard.press('ArrowLeft')
  await page.clock.fastForward(999)
  await page.mouse.move(180, 90)
  await expect(root).toHaveAttribute('data-active', 'true')
  await page.clock.fastForward(1)
  await expect(root).toHaveAttribute('data-returning', 'true')
  await expect(canvas).toBeVisible()
  await page.clock.fastForward(500)
  await expectPageBackground(page, 'rgb(131, 131, 134)')
  const halfway = await ink(page)
  expect(halfway.width).toBeGreaterThan(180)
  expect(halfway.width).toBeLessThan(page.viewportSize()!.width * 0.89)
  await page.clock.fastForward(499)
  await expect(root).toHaveAttribute('data-returning', 'true')
  await page.clock.fastForward(17)
  await expect(root).toHaveAttribute('data-returning', 'false')
  await expectPageBackground(page, 'rgb(255, 255, 255)')
  await expect(page.getByRole('button', { name: 'Debug settings' })).toHaveCount(0)
  await expect(canvas).toBeVisible()
  expect((await frame(page)).equals(reference)).toBe(true)

  await page.clock.resume()
  await tap()
  await expect(canvas).toBeVisible()
  await expect(page.locator('[aria-pressed=true]')).toHaveCount(0)
  const width = page.viewportSize()!.width
  await expect.poll(async () => (await ink(page)).width).toBeGreaterThan(width * 0.6)
})

test('letters turn blue throughout the return and the underline fades in over the last 200 ms @mobile', async ({
  page,
}) => {
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
  // Black metal isolates the blue contribution. Keep the word level so
  // a single row covers the full width of the translucent underline.
  await seedSettings(page, { ...stillLetters, brightness: 0, yaw: 0, elevation: 0, flash: 0 })
  await page.goto('/')
  await expect(page.locator('[data-ready]')).toHaveAttribute('data-ready', 'true')
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'))
  await page.keyboard.press('Enter')
  await page.clock.fastForward(1000)
  await page.keyboard.press('Escape')
  const { width, height } = page.viewportSize()!
  for (const [delay, blue, lineBlue] of [
    [500, 128, 0],
    [300, 231, 0],
    [100, 249, 128],
    [100, 255, 255],
  ] as const) {
    await page.clock.fastForward(delay)
    const pixels = await frame(page)
    let letters = 0
    let underline = 0
    for (let y = 0; y < height; y++) {
      let line = 0
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 3
        const r = pixels[i]!
        const b = pixels[i + 2]!
        if (r < 3 && Math.abs(b - blue) < 4) letters++
        // Only the underline has an unbroken blue run across the word.
        // Subtract the nearly neutral background to measure its opacity.
        line = b - r > 30 ? line + 1 : 0
        if (line >= 150) underline = Math.max(underline, b - r)
      }
    }
    expect(letters).toBeGreaterThan(500)
    expect(Math.abs(underline - lineBlue)).toBeLessThan(10)
  }
})

test('WebGL2 supports throwing, orbit, zoom, charge and reset', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  // Leave room above the held letter even after the grab spring settles.
  // With the default zoom step, only the first frame clears 40 pixels.
  // This test explicitly returns with Escape. Give slow software renderers
  // time for the orbit and wheel gestures between clicks.
  await seedSettings(page, { ...stillLetters, keyZoom: 1.5, idle: 30 })
  await page.goto('/?backend=webgl2')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: 'Debug settings' })).toBeVisible()
  await expect(page.locator('[data-ready]')).toHaveAttribute('data-backend', 'WebGL2')
  await expect.poll(async () => (await ink(page)).area).toBeGreaterThan(17000)
  // With sparks disabled, neither the letters nor the underline should leave any link blue.
  const play = await frame(page)
  let linkBlue = 0
  for (let i = 0; i < play.length; i += 3) {
    if (play[i] === 0 && play[i + 1] === 0 && play[i + 2] === 255) linkBlue++
  }
  expect(linkBlue).toBe(0)
  await page.mouse.move(535, 345)
  await expect(page.locator('canvas')).toHaveCSS('cursor', 'move')
  await page.mouse.down()
  await page.mouse.move(560, 1, { steps: 8 })
  await expect.poll(async () => (await ink(page)).top).toBeLessThan(8)
  // The same drag can reach the new ceiling after zooming out.
  await page.keyboard.press('-')
  await expect.poll(async () => (await ink(page)).top).toBeGreaterThan(40)
  await page.mouse.move(565, 1)
  await expect.poll(async () => (await ink(page)).top).toBeLessThan(8)
  await page.mouse.up()
  // A throw stays in flight until the full return, so start a fresh view for orbit.
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Debug settings' })).toHaveCount(0)
  await page.keyboard.press('Enter')
  await expect.poll(async () => (await ink(page)).width).toBeGreaterThan(795)
  await page.mouse.move(120, 130)
  await page.mouse.down()
  await page.mouse.move(300, 128, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await ink(page)).width).toBeLessThan(560)
  await page.keyboard.press('0')
  await expect.poll(async () => (await ink(page)).width).toBeGreaterThan(810)
  await page.mouse.wheel(0, -120)
  await expect.poll(async () => (await ink(page)).width).toBeGreaterThan(870)
  await page.mouse.move(540, 135)
  await page.mouse.down()
  await page.waitForTimeout(1000)
  await page.mouse.up()
  const blast = await frame(page)
  await page.waitForTimeout(300)
  expect((await frame(page)).equals(blast)).toBe(false)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Debug settings' })).toHaveCount(0)
  await expect.poll(async () => (await ink(page)).width).toBeLessThan(162)
  expect(errors).toEqual([])
})

test('early taps wait for the model, with reduced motion and recovery from load failure @mobile', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.route('**/letters.glb', route => route.abort())
  await page.goto('/?backend=webgl2')
  await page.mouse.click(50, 75)
  await expect(page.getByRole('alert')).toBeVisible()
  await page.unroute('**/letters.glb')
  await page.getByRole('button', { name: 'Retry with WebGL2' }).click()
  await expect(page.locator('canvas')).toBeVisible()
  await expect.poll(async () => (await ink(page)).area).toBeGreaterThan(1700)
})

test('two fingers can transition from a letter to pinch zoom without a blast', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 400, height: 800 },
    isMobile: true,
    hasTouch: true,
  })
  try {
    const page = await context.newPage()
    const session = await context.newCDPSession(page)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await seedSettings(page, stillLetters)
    await page.goto('/?backend=webgl2')
    await page.touchscreen.tap(198, 410)
    await expect(page.getByRole('button', { name: 'Debug settings' })).toBeVisible()
    await expect.poll(async () => (await ink(page)).width).toBeGreaterThan(290)
    const start = (await ink(page)).area
    const fingers = (gap: number) => [
      { id: 1, x: 198 - gap, y: 394 },
      { id: 2, x: 270 + gap, y: 394 },
    ]
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: fingers(0) })
    for (const gap of [4, 10, 16, 24]) {
      await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: fingers(gap) })
    }
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect.poll(async () => (await ink(page)).area).toBeGreaterThan(start * 1.3)
    expect(errors).toEqual([])
  } finally {
    await context.close()
  }
})

test('the real word is visible before physics loads and an early tap uses that same canvas', async ({ page }) => {
  let allowPhysics!: () => void
  const loading = new Promise<void>(resolve => {
    allowPhysics = resolve
  })
  await page.route('**/rapier-*.js', async route => {
    await loading
    await route.continue()
  })
  await page.goto('/?backend=webgl2')
  const canvas = page.locator('canvas')
  await expect(canvas).toBeVisible()
  const original = await canvas.elementHandle()
  try {
    await expect.poll(async () => (await ink(page)).width).toBeGreaterThan(155)
    await expect(page.locator('[data-ready]')).toHaveAttribute('data-ready', 'false')
    await page.mouse.click(170, 120)
  } finally {
    allowPhysics()
  }
  await expect.poll(async () => (await ink(page)).width).toBeGreaterThan(545)
  expect(await original!.evaluate(el => el === document.querySelector('canvas'))).toBe(true)
})

test('debug settings update the same scene, persist on request and export as JSON', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await page.goto('/?backend=webgl2')
  const root = page.locator('[data-ready]')
  await expect(root).toHaveAttribute('data-ready', 'true')
  await page.keyboard.press('d')
  const panel = page.getByRole('region', { name: 'Scene settings' })
  const width = panel.getByRole('spinbutton', { name: 'Front width (px) value' })
  await width.fill('230')
  await width.press('Enter')
  await expect(root).toHaveAttribute('data-active', 'false')
  await page.keyboard.press('d')
  await expect.poll(async () => (await ink(page)).width).toBeGreaterThan(225)
  await page.mouse.click(100, 120)
  await page.getByRole('button', { name: 'Debug settings' }).click()
  await panel.getByLabel('Hold open').check()
  await panel.getByText('Physics', { exact: true }).click()
  const gravity = panel.getByRole('spinbutton', { name: 'Gravity Y value' })
  await gravity.fill('-8.5')
  const depth = panel.getByRole('spinbutton', { name: 'Letter depth value' })
  await expect(depth).toHaveValue('1')
  await depth.fill('1.5')
  await panel.getByRole('button', { name: 'Burst' }).click()
  await panel.getByRole('button', { name: 'Copy settings' }).click()
  await expect(panel).toContainText('Copied all settings')
  const json = await page.evaluate(() => navigator.clipboard.readText())
  expect(JSON.parse(json)).toMatchObject({
    frontWidth: 230,
    gravity: -8.5,
    frontDepth: 0.001,
    playDepth: 1.5,
    idle: 3,
    duration: 1,
  })
  await panel.getByRole('button', { name: 'Save locally' }).click()
  await page.reload()
  await expect(panel).toHaveCount(0)
  await expect.poll(async () => (await ink(page)).width).toBeGreaterThan(225)
  await page.keyboard.press('d')
  await panel.getByText('Physics', { exact: true }).click()
  await expect(depth).toHaveValue('0.001')
  await panel.getByRole('button', { name: 'Burst' }).click()
  await expect(depth).toHaveValue('1.5')
  await panel.getByRole('button', { name: 'Defaults' }).click()
  await expect(depth).toHaveValue('1')
  await expect(gravity).toHaveValue('0')
  await panel.getByRole('button', { name: 'Front', exact: true }).click()
  await expect(root).toHaveAttribute('data-returning', 'false')
  await expect(depth).toHaveValue('0.001')
  await panel.getByRole('button', { name: 'Camera', exact: true }).click()
  await expect(width).toHaveValue('160')
})

test('debug preview can hold a blast open, then return on the configured deadline @mobile', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
  await page.goto('/?debug&backend=webgl2')
  const root = page.locator('[data-ready]')
  await expect(root).toHaveAttribute('data-ready', 'true')
  const panel = page.getByRole('region', { name: 'Scene settings' })
  await panel.getByRole('button', { name: 'Timing' }).click()
  await panel.getByRole('spinbutton', { name: 'Click timeout (s) value' }).fill('2')
  await panel.getByRole('spinbutton', { name: 'Simulation speed value' }).fill('0.1')
  const hold = panel.getByLabel('Hold open')
  await hold.check()
  await panel.getByRole('button', { name: 'Burst' }).click()
  await expect(panel.getByRole('slider', { name: 'Simulation speed' })).toHaveValue('0.1')
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'))
  await expect(root).toHaveAttribute('data-active', 'true')
  await hold.uncheck({ force: true })
  await page.clock.fastForward(1999)
  await expect(root).toHaveAttribute('data-active', 'true')
  await page.clock.fastForward(1)
  await expect(root).toHaveAttribute('data-returning', 'true')
  await page.clock.fastForward(1050)
  await expect(root).toHaveAttribute('data-returning', 'false')
  await expect(panel).toBeVisible()
  await page.keyboard.press('d')
  await expect(page.locator('main')).toHaveText('')
  await expect.poll(async () => (await ink(page)).width).toBeLessThan(162)
})

test('live camera follows orbit, pan, dolly and reset independently of settings', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  // Keep the orbit drag on the background even after the burst.
  await seedSettings(page, stillLetters)
  await page.goto('/?debug&backend=webgl2')
  await expect(page.locator('[data-ready]')).toHaveAttribute('data-ready', 'true')
  const panel = page.getByRole('region', { name: 'Scene settings' })
  await expect(panel.getByRole('button', { name: 'Play', exact: true })).toHaveCount(0)
  await panel.getByLabel('Hold open').check()
  const live = panel.getByRole('group', { name: 'Live camera' })
  const yaw = live.getByRole('slider', { name: 'Azimuth (°)' })
  const pitch = live.getByRole('slider', { name: 'Elevation (°)' })
  const distance = live.getByRole('slider', { name: 'Distance' })
  const zoom = live.getByLabel('Live zoom')
  const position = live.getByLabel('Camera position')
  const target = live.getByLabel('Camera target')
  await expect(yaw).toHaveValue('0')
  await expect(yaw).toBeEnabled()
  await expect(pitch).toBeEnabled()
  await expect(distance).toBeEnabled()
  const front = await position.textContent()
  const frontDistance = await distance.inputValue()
  await yaw.press('ArrowRight')
  await pitch.press('ArrowLeft')
  await expect(yaw).toHaveValue('0.1')
  await expect(pitch).toHaveValue('-0.1')
  await expect(distance).toHaveValue(frontDistance)
  await expect(position).not.toHaveText(front!)
  await distance.press('ArrowLeft')
  await expect(distance).not.toHaveValue(frontDistance)
  await expect(page.locator('[data-ready]')).toHaveAttribute('data-active', 'false')
  await live.getByRole('button', { name: 'Reset view' }).click()
  await expect(position).toHaveText(front!)
  await expect(yaw).toHaveValue('0')
  await page.mouse.click(530, 360)
  await expect(panel.getByRole('button', { name: 'Burst' })).toHaveAttribute('aria-pressed', 'true')
  await expect(distance).toHaveValue('19')
  await expect(yaw).toHaveValue('-12')
  await expect(pitch).toHaveValue('13')
  const initial = await position.textContent()
  await page.mouse.move(40, 30)
  await page.mouse.down()
  await page.mouse.move(210, 100, { steps: 5 })
  await page.mouse.up()
  await expect(yaw).not.toHaveValue('-12')
  await expect(pitch).not.toHaveValue('13')
  await expect(position).not.toHaveText(initial!)
  await page.mouse.move(35, 30)
  await page.mouse.down({ button: 'right' })
  await page.mouse.move(65, 55, { steps: 4 })
  await page.mouse.up({ button: 'right' })
  await expect(target).not.toHaveText('0.00  0.00  0.00')
  const originalZoom = await zoom.textContent()
  await page.mouse.wheel(0, -250)
  await expect(distance).not.toHaveValue('19')
  await expect(zoom).not.toHaveText(originalZoom!)
  await yaw.press('Home')
  await expect(yaw).toHaveValue('-180')
  await panel.getByRole('button', { name: 'Copy settings' }).click()
  await expect(panel).toContainText('Copied all settings')
  const config = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()))
  expect(config).toMatchObject({ yaw: -12, elevation: 13, perspective: 19, zoom: 1, sparkHue: 360, spread: 360 })
  expect(config).not.toHaveProperty('launch')
  expect(config).not.toHaveProperty('kick')
  await panel.getByRole('button', { name: 'Front', exact: true }).click()
  await expect(position).toHaveText(front!)
  await expect(yaw).toHaveValue('0')
  await expect(pitch).toHaveValue('0')
  await expect(target).toHaveText('0.00  0.00  0.00')
})

test('the collision outline follows the viewport and taps still spark near the edge @mobile', async ({
  page,
  isMobile,
}) => {
  await seedSettings(page, {
    zoom: 0.5,
    yaw: 0,
    elevation: 0,
    approach: 0.1,
    speed: 0.2,
    impulse: 0,
    drift: 0,
    flash: 0,
    pointer: 0,
    size: 2,
    count: 200,
  })
  await page.goto('/?debug')
  await expect(page.locator('[data-ready]')).toHaveAttribute('data-ready', 'true')
  const { width, height } = page.viewportSize()!
  const tap = (x: number) =>
    isMobile ? page.touchscreen.tap(width * x, height / 2) : page.mouse.click(width * x, height / 2)
  const measure = async () => {
    const pixels = await frame(page)
    let wall = 0,
      sparks = 0
    for (let y = Math.floor(height / 2 - width * 0.05); y < height / 2 + width * 0.05; y++) {
      for (let x = 0; x < width * 0.22; x++) {
        const i = (y * width + x) * 3
        const r = pixels[i]!,
          g = pixels[i + 1]!,
          b = pixels[i + 2]!
        if (x < 2 && g - r > 35 && b > g) wall++
        if (x > 2 && x < width * 0.16 && Math.max(r, g, b) > 115) sparks++
      }
    }
    return { wall, sparks }
  }
  await page.getByRole('button', { name: 'Physics' }).click()
  const toggle = page.getByRole('checkbox', { name: 'Show bounding box' })
  await expect(toggle).not.toBeChecked()
  await toggle.check()
  await page.getByRole('button', { name: 'Close settings' }).click()
  const frontWalls = async () => {
    const pixels = await frame(page)
    let cyan = 0
    for (let i = 0; i < pixels.length; i += 3) {
      if (pixels[i + 1]! - pixels[i]! > 20 && pixels[i + 2]! > pixels[i + 1]!) cyan++
    }
    return cyan
  }
  await expect.poll(frontWalls).toBeGreaterThan(100)
  const frontWithBounds = await frame(page)
  await tap(0.5)
  await expectPageBackground(page, 'rgb(6, 7, 12)')
  await expect.poll(async () => (await measure()).wall).toBeGreaterThan(10)
  expect((await measure()).sparks).toBe(0)
  await tap(0.08)
  await expect.poll(async () => (await measure()).sparks).toBeGreaterThan(10)
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Debug settings' })).toHaveCount(0)
  await expect.poll(async () => (await frame(page)).equals(frontWithBounds)).toBe(true)
  await page.keyboard.press('d')
  await page.getByRole('button', { name: 'Physics' }).click()
  await toggle.uncheck()
  await page.keyboard.press('d')
  await expect.poll(frontWalls).toBe(0)
})

test('extra taps and charged explosions leave the camera alone @mobile', async ({ page, isMobile }) => {
  await page.clock.install({ time: new Date('2026-01-01T12:00:00Z') })
  await page.goto('/?debug')
  await expect(page.locator('[data-ready]')).toHaveAttribute('data-ready', 'true')
  const camera = page.getByRole('group', { name: 'Live camera' })
  const distance = camera.getByRole('slider', { name: 'Distance' })
  const zoom = camera.getByLabel('Live zoom')
  const tap = () => (isMobile ? page.touchscreen.tap(95, 480) : page.mouse.click(95, 480))
  await page.clock.pauseAt(new Date('2026-01-01T12:01:00Z'))
  await tap()
  await page.clock.fastForward(200)
  await tap()
  await page.clock.fastForward(100)
  // Another tap during the initial move should not jump to the endpoint.
  expect(Number(await distance.inputValue())).toBeGreaterThan(19)
  await page.clock.fastForward(600)
  await expect(zoom).toHaveText('1.00×')
  await expect(distance).toHaveValue('19')
  // The live slider sets a fixed angle without keyboard orbit inertia.
  await camera.getByRole('slider', { name: 'Azimuth (°)' }).press('ArrowRight')
  await page.keyboard.press('+')
  await page.clock.fastForward(100)
  await expect(zoom).toHaveText('1.25×')
  const pose = await camera.innerText()
  await tap()
  for (const delay of [50, 200, 850, 1600]) {
    await page.clock.fastForward(delay)
    expect(await camera.innerText()).toBe(pose)
  }
  await page.mouse.move(90, 480)
  await page.mouse.down()
  await page.clock.fastForward(1500)
  await page.mouse.up()
  for (const delay of [100, 1000, 1600, 299]) {
    await page.clock.fastForward(delay)
    expect(await camera.innerText()).toBe(pose)
  }
  await page.clock.fastForward(1)
  await expect(page.locator('[data-ready]')).toHaveAttribute('data-returning', 'true')
})

test('each settings category exposes its tuning ranges and defaults @mobile', async ({ page }) => {
  await page.goto('/?debug&backend=webgl2')
  await expect(page.locator('[data-ready]')).toHaveAttribute('data-ready', 'true')
  const panel = page.getByRole('region', { name: 'Scene settings' })
  const categories = panel.getByRole('group', { name: 'Settings category' })
  for (const group of groups) {
    await categories.getByRole('button', { name: group, exact: true }).click()
    const actual = await panel.getByRole('spinbutton').evaluateAll(inputs =>
      inputs.map(node => {
        const input = node as HTMLInputElement
        return {
          label: input.getAttribute('aria-label'),
          value: input.valueAsNumber,
          min: Number(input.min),
          max: Number(input.max),
          step: Number(input.step),
        }
      }),
    )
    const expected = keys
      .filter(key => parameters[key].group === group && key !== 'playDepth')
      .map(key => {
        const { title, value, min, max, step } = parameters[key]
        return { label: title + ' value', value, min, max, step }
      })
    expect(actual).toEqual(expected)
  }
})

test('keyboard zoom and reset follow the configured camera controls at rest and in play', async ({ page }) => {
  await page.goto('/?debug&backend=webgl2')
  await expect(page.locator('[data-ready]')).toHaveAttribute('data-ready', 'true')
  const panel = page.getByRole('region', { name: 'Scene settings' })
  await panel.getByLabel('Hold open').check()
  const yaw = panel.getByRole('slider', { name: 'Azimuth (°)' })
  const zoom = panel.getByLabel('Live zoom')
  await yaw.press('ArrowRight')
  await expect(yaw).toHaveValue('0.1')
  await page.keyboard.press('Shift+R')
  await expect(yaw).toHaveValue('0')
  await panel.getByRole('spinbutton', { name: 'Key zoom factor value' }).fill('1.5')
  await panel.getByRole('button', { name: 'Timing' }).click()
  await panel.getByRole('spinbutton', { name: 'Reset view (s) value' }).fill('0')
  await panel.getByRole('button', { name: 'Camera', exact: true }).click()
  await panel.getByRole('button', { name: 'Burst' }).click()
  await expect(zoom).toHaveText('1.00×')
  await page.keyboard.press('+')
  await expect(zoom).toHaveText('1.50×')
  await page.keyboard.press('0')
  await expect(zoom).toHaveText('1.00×')
  await panel.getByRole('button', { name: 'Front', exact: true }).click()
  await expect(panel.getByRole('button', { name: 'Reset view' })).toBeDisabled()
  await expect(yaw).toBeEnabled()
  await expect(yaw).toHaveValue('0')
})
