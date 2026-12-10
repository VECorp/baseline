import { createServer } from "node:http"

import { fakeRiot } from "../src/test/fake-riot"

/**
 * Where the dev server finds the fake Riot in E2E runs (RIOT_API_URL, see playwright.config.ts):
 * 100 above the app's port, so a second copy (PORT=3301) runs its own fake on 3401.
 */
export const FAKE_RIOT_PORT = (Number(process.env.PORT) || 3300) + 100

/** Serves src/test/fake-riot.ts at http://localhost:{FAKE_RIOT_PORT}/{host}{path}. Resolves to a function that stops it. */
export function startFakeRiot(): Promise<() => Promise<void>> {
  const server = createServer(async (req, res) => {
    const [, host, ...rest] = (req.url ?? "/").split("/")
    const answer = fakeRiot(host, `/${rest.join("/")}`)
    res.writeHead(answer.status, Object.fromEntries(answer.headers))
    res.end(await answer.text())
  })
  return new Promise((resolve, reject) => {
    server.once("error", reject)
    server.listen(FAKE_RIOT_PORT, "127.0.0.1", () =>
      resolve(() => new Promise<void>((done) => server.close(() => done())))
    )
  })
}
