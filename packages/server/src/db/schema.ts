import type { ShipClassId } from "@black-tide/shared"
import { integer, jsonb, pgTable, serial, text, timestamp, uuid } from "drizzle-orm/pg-core"


export const users = pgTable("users", {
    id: uuid('id').defaultRandom().primaryKey(),
    username: text('username').notNull().unique(),
    password: text("password").notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull()
})

export const captainProfiles = pgTable('captain_profiles', {
    id: serial('id').primaryKey(),
    userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: "cascade" }),
    bankedGold: integer('banked_gold').notNull().default(250),
    shipClass: text('ship_class').$type<ShipClassId>().notNull().default('sloop'),
    unlockedShips: jsonb('unlocked_ships').$type<ShipClassId[]>().notNull().default(['sloop']),
    hullTier: integer('hull_tier').notNull().default(0),
    sailsTier: integer('sails_tier').notNull().default(0),
    cannonsTier: integer('cannons_tier').notNull().default(0),
    infamy: integer('infamy').notNull().default(0),
    updatedAt: timestamp('updated_at').defaultNow().notNull()
})