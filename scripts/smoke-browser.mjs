import { chromium } from 'playwright-core'

const BASE_URL = process.env.BASE_URL || 'http://localhost:3001'
const PAGES = [
  // The root has no page of its own: signed out, it redirects to /sign-in.
  { path: '/', selector: 'input[type="password"]' },
  { path: '/sign-in', selector: 'input[type="password"]' },
  { path: '/sign-up', selector: 'input[type="password"]' },
  { path: '/talk-to-sales', selector: 'form' },
  { path: '/status', selector: 'h1' },
]

const browser = await chromium.launch()
const failures = []

for (const { path, selector } of PAGES) {
  const page = await browser.newPage()
  const problems = []
  page.on('pageerror', (error) => problems.push(`script error: ${error.message}`))
  page.on('response', (response) => {
    if (response.url().includes('/_next/static/') && response.status() >= 400)
      problems.push(`asset ${response.status()}: ${response.url()}`)
  })
  page.on('console', (message) => {
    if (message.text().includes('Content Security Policy'))
      problems.push(`CSP: ${message.text()}`)
  })

  try {
    const response = await page.goto(`${BASE_URL}${path}`, {
      waitUntil: 'load',
      timeout: 30000,
    })
    if (response?.status() !== 200)
      problems.push(`status ${response?.status()}`)
    await page.locator(selector).first().waitFor({ timeout: 15000 })
  } catch (error) {
    problems.push(error.message.split('\n')[0])
  }

  console.log(`${problems.length ? 'FAIL' : 'ok  '} ${path}`)
  failures.push(...problems.map((problem) => `${path}: ${problem}`))
  await page.close()
}

await browser.close()

if (failures.length) {
  console.error(failures.join('\n'))
  process.exit(1)
}
