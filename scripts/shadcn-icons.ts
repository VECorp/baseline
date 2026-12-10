/**
 * Baseline uses react-icons as its only icon library, but the shadcn CLI
 * generates components that import from lucide-react. This codemod rewrites
 * those imports to the same icons from `react-icons/lu` (react-icons' copy of
 * the Lucide set), keeping the local names so component bodies stay untouched:
 *
 *   import { ChevronDownIcon } from "lucide-react"
 *   -> import { LuChevronDown as ChevronDownIcon } from "react-icons/lu"
 *
 * Usage:
 *   pnpm ui:add dialog sheet   # shadcn add + this codemod
 *   pnpm ui:icons              # codemod only
 */
import { execFileSync } from "node:child_process"
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { join, relative } from "node:path"

const ROOT = join(import.meta.dirname, "..")
const SRC = join(ROOT, "src")

// Lucide renamed some icons over time; react-icons only ships current names.
const RENAMED: Record<string, string> = {
  AlertCircle: "CircleAlert",
  AlertTriangle: "TriangleAlert",
  CheckCircle: "CircleCheckBig",
  CheckCircle2: "CircleCheck",
  Loader2: "LoaderCircle",
  MoreHorizontal: "Ellipsis",
  MoreVertical: "EllipsisVertical",
  XCircle: "CircleX",
  XOctagon: "OctagonX",
}

const TYPE_REPLACEMENTS: Record<string, string> = {
  LucideIcon: "IconType",
  LucideProps: "IconBaseProps",
}

const IMPORT_RE = /import\s+(type\s+)?\{([^}]*)\}\s*from\s*["']lucide-react["'];?/g

function availableIcons(): Set<string> {
  const dts = readFileSync(join(ROOT, "node_modules/react-icons/lu/index.d.ts"), "utf8")
  return new Set([...dts.matchAll(/declare const (Lu\w+):/g)].map((m) => m[1]))
}

function toReactIcon(lucideName: string, icons: Set<string>): string {
  const base = lucideName.replace(/^Lucide/, "").replace(/Icon$/, "")
  const target = `Lu${RENAMED[base] ?? base}`
  if (!icons.has(target)) {
    throw new Error(
      `No react-icons/lu export for lucide icon "${lucideName}" (tried ${target}). Add it to RENAMED in scripts/shadcn-icons.ts.`
    )
  }
  return target
}

function rewrite(source: string, icons: Set<string>): string {
  return source.replace(IMPORT_RE, (_match, typeOnly: string | undefined, specifiers: string) => {
    const iconSpecifiers: string[] = []
    const typeSpecifiers: string[] = []
    for (const raw of specifiers
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)) {
      const isType = Boolean(typeOnly) || raw.startsWith("type ")
      const [imported, local = imported] = raw.replace(/^type\s+/, "").split(/\s+as\s+/)
      if (imported in TYPE_REPLACEMENTS) {
        const replacement = TYPE_REPLACEMENTS[imported]
        typeSpecifiers.push(local === replacement ? replacement : `${replacement} as ${local}`)
      } else if (isType) {
        throw new Error(`Unknown lucide-react type import "${imported}"`)
      } else {
        iconSpecifiers.push(`${toReactIcon(imported, icons)} as ${local}`)
      }
    }
    const lines: string[] = []
    if (iconSpecifiers.length) lines.push(`import { ${iconSpecifiers.join(", ")} } from "react-icons/lu"`)
    if (typeSpecifiers.length) lines.push(`import type { ${typeSpecifiers.join(", ")} } from "react-icons"`)
    return lines.join("\n")
  })
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(tsx?|jsx?)$/.test(name) ? [path] : []
  })
}

function run() {
  const args = process.argv.slice(2)
  if (args[0] === "--add") {
    const components = args.slice(1)
    if (components.length === 0) throw new Error("Usage: pnpm ui:add <component...>")
    execFileSync("pnpm", ["exec", "shadcn", "add", "-y", ...components], {
      cwd: ROOT,
      stdio: "inherit",
    })
  }

  const icons = availableIcons()
  let changed = 0
  for (const file of sourceFiles(SRC)) {
    const before = readFileSync(file, "utf8")
    if (!before.includes("lucide-react")) continue
    const after = rewrite(before, icons)
    if (after.includes("lucide-react")) {
      throw new Error(`Could not rewrite every lucide-react import in ${relative(ROOT, file)}`)
    }
    writeFileSync(file, after)
    changed++
    console.log(`react-icons: ${relative(ROOT, file)}`)
  }
  console.log(changed ? `Rewrote ${changed} file(s).` : "No lucide-react imports found.")
}

run()
