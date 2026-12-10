// What every Nexus database starts with. Shared by migrations (in SQL), the
// baseline service, seeds and tests.

/** Nexus's own host, which runs Nexus's tournaments. */
export const OFFICIAL_HOST = { handle: "nexus", name: "Nexus" } as const
