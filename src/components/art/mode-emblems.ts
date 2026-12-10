// The emblems the League client shows for the built-in game modes, from the
// client's game-mode assets (mirrored by Community Dragon:
// raw.communitydragon.org/latest/plugins/rcp-be-lol-game-data/global/default/
// content/src/leagueclient/gamemodeassets/<classic_sru|aram>/img/icon-victory.png).
// Used under Riot's "Legal Jibber Jabber" policy, whose notice is in the site
// footer. Modes admins add later have no emblem and keep their generated art.
import type { StaticImageData } from "next/image"

import aram from "@/assets/modes/aram.png"
import summonersRift from "@/assets/modes/summoners-rift.png"

/** The built-in modes, by name, lowercase. */
const MODE_EMBLEMS: Record<string, StaticImageData> = {
  "summoner's rift": summonersRift,
  aram,
}

export const emblemFor = (modeName: string) => MODE_EMBLEMS[modeName.trim().toLowerCase()] ?? null
