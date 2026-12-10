/** Generates binary fixtures for the E2E suite (a generic player photo). */
import { mkdir } from "node:fs/promises"

import sharp from "sharp"

import { demoAvatarSvg } from "./lib/demo-avatar"

async function main() {
  await mkdir("e2e/fixtures", { recursive: true })
  await sharp(Buffer.from(demoAvatarSvg(12345, 23)))
    .resize(1200, 1500)
    .jpeg({ quality: 88 })
    .toFile("e2e/fixtures/player-photo.jpg")
  console.log("Wrote e2e/fixtures/player-photo.jpg")
}

void main()
