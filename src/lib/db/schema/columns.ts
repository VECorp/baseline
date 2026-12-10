import { timestamp, uuid } from "drizzle-orm/pg-core"

export const timestamptz = () => timestamp({ withTimezone: true })

export const id = () => uuid().primaryKey().defaultRandom()

export const timestamps = {
  createdAt: timestamptz().notNull().defaultNow(),
  updatedAt: timestamptz()
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
}
