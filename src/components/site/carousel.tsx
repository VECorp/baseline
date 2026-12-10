"use client"

import { useRef, useState, useSyncExternalStore, type CSSProperties, type PointerEvent, type ReactNode } from "react"
import { LuPause, LuPlay } from "react-icons/lu"

import { cn } from "@/lib/utils"

export type CarouselSlide = {
  id: string
  /** Names the slide for screen readers and its picker button. */
  label: string
  /** A short line over the label in the "Up next" list on big screens, e.g. its date. */
  caption?: string
  /** Fills the slide behind its content. Decorative. */
  art: ReactNode
  content: ReactNode
}

const reducedMotionQuery = "(prefers-reduced-motion: reduce)"

function usePrefersReducedMotion() {
  return useSyncExternalStore(
    (onChange) => {
      const query = window.matchMedia(reducedMotionQuery)
      query.addEventListener("change", onChange)
      return () => query.removeEventListener("change", onChange)
    },
    () => window.matchMedia(reducedMotionQuery).matches,
    () => false
  )
}

/**
 * A full-width slideshow: slides cross-fade over slowly drifting art and move on
 * by themselves, with a progress bar on the current one. It holds still while
 * the pointer or focus is on it, when paused, and for people who prefer reduced
 * motion. Swipe on touch screens; every slide has a button.
 */
export function Carousel({
  label,
  slides,
  intervalMs = 7000,
  className,
}: {
  label: string
  slides: CarouselSlide[]
  intervalMs?: number
  className?: string
}) {
  const [index, setIndex] = useState(0)
  const [paused, setPaused] = useState(false)
  // Held still while a mouse is over it or focus is in it (touch taps don't count as hovering).
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const reduced = usePrefersReducedMotion()
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const many = slides.length > 1
  const running = many && !paused && !hovered && !focused && !reduced

  const go = (next: number) => setIndex((next + slides.length) % slides.length)

  // Slides only move on their own without reduced motion, so only then is there anything to pause.
  const pauseButton = (className?: string) =>
    reduced ? null : (
      <button
        type="button"
        onClick={() => setPaused((p) => !p)}
        aria-label={paused ? "Play slideshow" : "Pause slideshow"}
        className={cn(
          "pointer-events-auto flex size-8 shrink-0 items-center justify-center rounded-full border border-white/20 bg-black/40 text-white backdrop-blur transition-colors outline-none hover:bg-black/60 focus-visible:ring-3 focus-visible:ring-white/60",
          className
        )}
      >
        {paused ? <LuPlay className="size-3.5" aria-hidden /> : <LuPause className="size-3.5" aria-hidden />}
      </button>
    )

  function onPointerDown(event: PointerEvent) {
    if (event.pointerType === "touch") swipe.current = { x: event.clientX, y: event.clientY }
  }
  function onPointerUp(event: PointerEvent) {
    const start = swipe.current
    swipe.current = null
    if (!start || !many) return
    const dx = event.clientX - start.x
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(event.clientY - start.y)) go(index + (dx < 0 ? 1 : -1))
  }

  return (
    <section
      aria-roledescription="carousel"
      aria-label={label}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") setHovered(true)
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setHovered(false)
      }}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false)
      }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      className={cn("hud-edge relative isolate grid touch-pan-y overflow-hidden bg-stage text-white", className)}
    >
      {slides.map((slide, i) => {
        const current = i === index
        return (
          <div
            key={slide.id}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${slides.length}: ${slide.label}`}
            aria-hidden={!current}
            inert={!current}
            className={cn(
              "relative isolate transition-opacity duration-700 ease-out [grid-area:1/1]",
              current ? "z-10 opacity-100" : "opacity-0"
            )}
          >
            <div aria-hidden className="absolute inset-0 -z-10 overflow-hidden">
              <div
                className={cn(
                  "absolute inset-0",
                  current && "motion-safe:animate-[nx-kenburns_16s_ease-in-out_infinite_alternate]"
                )}
              >
                {slide.art}
              </div>
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/10" />
              <div className="absolute inset-0 bg-gradient-to-r from-black/75 via-black/30 to-transparent" />
            </div>
            {slide.content}
          </div>
        )
      })}

      {many ? (
        // Phones: a row of progress bars along the bottom. Big screens: an "Up next" schedule down the right side.
        <div className="pointer-events-none relative z-20 self-end [grid-area:1/1] lg:self-stretch">
          <div className="mx-auto flex h-full max-w-6xl items-end gap-3 px-4 pb-8 sm:px-6 sm:pb-12 lg:items-center lg:justify-end lg:pb-0">
            {/* Beside the progress bars on phones, beside "Up next" on big screens. */}
            {pauseButton("lg:hidden")}
            <div className="pointer-events-auto flex flex-1 flex-col gap-2 lg:w-72 lg:flex-none">
              <div className="hidden items-center justify-between pl-1 lg:flex">
                <p className="kicker text-white/70">Up next</p>
                {pauseButton()}
              </div>
              <ul className="flex flex-1 gap-2 lg:flex-col lg:gap-1.5">
                {slides.map((slide, i) => (
                  <li key={slide.id} className="flex-1 sm:max-w-24 lg:max-w-none">
                    <button
                      type="button"
                      onClick={() => go(i)}
                      aria-current={i === index ? "true" : undefined}
                      className={cn(
                        "group flex h-6 w-full items-center outline-none focus-visible:ring-3 focus-visible:ring-white/60",
                        "lg:h-auto lg:flex-col lg:items-stretch lg:gap-2 lg:bg-black/45 lg:py-2.5 lg:pr-4 lg:pl-3.5 lg:text-left lg:backdrop-blur-md lg:transition-colors lg:[--chamfer:0.5rem] lg:chamfer lg:hover:bg-black/65",
                        i === index && "lg:bg-black/70"
                      )}
                    >
                      {/* Its name is what it shows (the schedule on big screens), read out on phones too. */}
                      <span className="sr-only">Show </span>
                      <span className="sr-only lg:not-sr-only lg:block lg:min-w-0">
                        {slide.caption ? (
                          <span
                            className={cn(
                              "block kicker",
                              i === index ? "text-brand-bright" : "text-white/60 group-hover:text-white/80"
                            )}
                          >
                            {slide.caption}
                          </span>
                        ) : null}{" "}
                        <span
                          className={cn(
                            // The schedule's cut corners hide focus rings, so keyboard focus underlines the name.
                            "block truncate font-display text-base leading-tight font-bold uppercase decoration-2 underline-offset-4 group-focus-visible:underline",
                            i === index ? "text-white" : "text-white/75 group-hover:text-white"
                          )}
                        >
                          {slide.label}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "relative block h-1 w-full overflow-hidden rounded-full bg-white/25 transition-colors group-hover:bg-white/40 lg:h-0.5",
                          // In the schedule only the slide on screen shows its progress.
                          i !== index && "lg:hidden"
                        )}
                      >
                        {i === index ? (
                          <span
                            key={index}
                            onAnimationIteration={() => go(index + 1)}
                            className={cn(
                              "absolute inset-0 origin-left rounded-full bg-white lg:bg-brand-bright",
                              !reduced && "animate-[nx-progress_var(--slide-ms)_linear_infinite]"
                            )}
                            style={
                              {
                                "--slide-ms": `${intervalMs}ms`,
                                animationPlayState: running ? "running" : "paused",
                              } as CSSProperties
                            }
                          />
                        ) : null}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  )
}
