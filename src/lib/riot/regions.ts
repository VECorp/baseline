// Riot's League servers ("platforms") and OP.GG's name for each.

type Server = { opgg: string }

const SERVERS: Record<string, Server> = {
  na1: { opgg: "na" },
  br1: { opgg: "br" },
  la1: { opgg: "lan" },
  la2: { opgg: "las" },
  euw1: { opgg: "euw" },
  eun1: { opgg: "eune" },
  tr1: { opgg: "tr" },
  ru: { opgg: "ru" },
  me1: { opgg: "me" },
  kr: { opgg: "kr" },
  jp1: { opgg: "jp" },
  oc1: { opgg: "oce" },
  sg2: { opgg: "sg" },
  tw2: { opgg: "tw" },
  vn2: { opgg: "vn" },
}

/** Baseline is played on NA, so a player whose server isn't known yet is taken to be there. */
export const DEFAULT_PLATFORM = "na1"

export const isKnownPlatform = (platform: string) => platform in SERVERS

/** OP.GG's name for a server, e.g. "euw" for euw1. */
export const opggRegion = (platform: string | null) => SERVERS[platform ?? DEFAULT_PLATFORM]?.opgg ?? "na"
