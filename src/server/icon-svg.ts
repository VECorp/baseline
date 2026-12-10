import type { IconType } from "react-icons"

type IconNode = { type: unknown; props: Record<string, unknown> & { children?: unknown } }

// react-icons uses React prop names. SVG keeps these few in camelCase; the rest (strokeWidth, fillRule...) are kebab-case.
const CAMEL_CASE_ATTRS = new Set([
  "viewBox",
  "baseProfile",
  "gradientTransform",
  "gradientUnits",
  "preserveAspectRatio",
])
const attrName = (key: string) =>
  CAMEL_CASE_ATTRS.has(key) ? key : key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)
const escapeAttr = (value: unknown) =>
  String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;")

function serializeNode(node: IconNode): string {
  const { children, ...props } = node.props
  const attrs = Object.entries(props)
    .filter(([, v]) => v !== undefined && v !== null && typeof v !== "object")
    .map(([k, v]) => ` ${attrName(k)}="${escapeAttr(v)}"`)
    .join("")
  const kids = (Array.isArray(children) ? children : children ? [children] : []) as IconNode[]
  return `<${String(node.type)}${attrs}>${kids.map(serializeNode).join("")}</${String(node.type)}>`
}

/** An icon as standalone SVG markup. `attrs` adds root attributes, e.g. x and y to place it inside another SVG. */
export function iconSvg(Icon: IconType, color: string, size: number, attrs: Record<string, string | number> = {}) {
  const element = (Icon as unknown as (props: object) => IconNode)({})
  const { attr, children } = element.props as { attr: Record<string, unknown>; children: IconNode[] }
  const svgAttrs = Object.entries({ ...attr, width: size, height: size, xmlns: "http://www.w3.org/2000/svg", ...attrs })
    .map(([k, v]) => ` ${attrName(k)}="${escapeAttr(v === "currentColor" ? color : v)}"`)
    .join("")
  const body = (Array.isArray(children) ? children : [children])
    .map(serializeNode)
    .join("")
    .replaceAll("currentColor", color)
  // Icons that rely on inherited fill (filled glyphs) get the color explicitly.
  return `<svg${svgAttrs}${attr.fill ? "" : ` fill="${color}"`}>${body}</svg>`
}

/**
 * Satori can't render react-icons components (they use React context), so each
 * icon's element tree is serialized to an SVG data URI instead.
 */
export function iconDataUri(Icon: IconType, color: string, size: number) {
  return `data:image/svg+xml;base64,${Buffer.from(iconSvg(Icon, color, size)).toString("base64")}`
}
