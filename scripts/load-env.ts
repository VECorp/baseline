// Import first in scripts: loads .env.local etc. the same way Next.js does.
import nextEnv from "@next/env"

nextEnv.loadEnvConfig(process.cwd())
