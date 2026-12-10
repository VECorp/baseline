// What every Baseline database starts with. Shared by migrations (in SQL), the
// baseline service, seeds and tests.

/** Baseline's own host, which runs Baseline's tournaments. */
export const OFFICIAL_HOST = { handle: "baseline", name: "Baseline" } as const
