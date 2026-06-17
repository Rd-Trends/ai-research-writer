import { relations, sql } from "drizzle-orm"
import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
  vector,
} from "drizzle-orm/pg-core"
import { user } from "./auth"

/**
 * Embedding dimensionality is load-bearing: it MUST match the embedding model
 * configured in `src/lib/embeddings.ts`. Changing it invalidates the corpus and
 * requires a full re-embed. See PRD §9.
 */
export const EMBEDDING_DIMENSIONS = 1536

export type ProjectType = "freeform" | "structured" | "research"
export type GroundingMode = "assisted" | "strict"
export type ReferenceFormat =
  | "apa"
  | "mla"
  | "chicago"
  | "ieee"
  | "harvard"
  | "vancouver"
export type ResourceType = "pdf" | "docx" | "url"
export type ResourceStatus = "pending" | "processing" | "ready" | "failed"

/** A retrievable chunk points back to its source via a locator. */
export type ChunkLocator = {
  page?: number
  heading?: string
  charStart?: number
  charEnd?: number
}

/** Bibliographic metadata extracted from a resource; feeds CSL-JSON later. */
export type ResourceMetadata = {
  author?: string
  year?: string
  publisher?: string
  title?: string
  url?: string
}

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    type: text("type", {
      enum: ["freeform", "structured", "research"],
    }).notNull(),
    groundingMode: text("grounding_mode", {
      enum: ["assisted", "strict"],
    })
      .notNull()
      .default("assisted"),
    referenceFormat: text("reference_format", {
      enum: ["apa", "mla", "chicago", "ieee", "harvard", "vancouver"],
    }),
    title: text("title").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("projects_user_idx").on(t.userId)]
)

export const resources = pgTable(
  "resources",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    type: text("type", { enum: ["pdf", "docx", "url"] }).notNull(),
    title: text("title").notNull(),
    sourceUrl: text("source_url"),
    storageKey: text("storage_key"),
    status: text("status", {
      enum: ["pending", "processing", "ready", "failed"],
    })
      .notNull()
      .default("pending"),
    error: text("error"),
    metadata: jsonb("metadata").$type<ResourceMetadata>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("resources_project_idx").on(t.projectId)]
)

export const chunks = pgTable(
  "chunks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    resourceId: uuid("resource_id")
      .notNull()
      .references(() => resources.id, { onDelete: "cascade" }),
    // Denormalised for hard project-scoped retrieval (always filter by this).
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    content: text("content").notNull(),
    locator: jsonb("locator").$type<ChunkLocator>(),
    chunkIndex: integer("chunk_index").notNull(),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }),
    // Track the model so a future migration can re-embed selectively.
    embeddingModel: text("embedding_model"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [
    index("chunks_embedding_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops")
    ),
    index("chunks_project_idx").on(t.projectId),
    index("chunks_resource_idx").on(t.resourceId),
    // Full-text search for hybrid retrieval (vector + FTS fused in M2).
    index("chunks_fts_idx").using(
      "gin",
      sql`to_tsvector('english', ${t.content})`
    ),
  ]
)

export const sections = pgTable(
  "sections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id"),
    order: integer("order").notNull(),
    title: text("title"),
    content: jsonb("content"), // TipTap / ProseMirror JSON
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (t) => [index("sections_project_idx").on(t.projectId)]
)

export const references = pgTable(
  "references",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    resourceId: uuid("resource_id").references(() => resources.id, {
      onDelete: "set null",
    }),
    cslJson: jsonb("csl_json").notNull(), // canonical bibliographic data
    citationKey: text("citation_key").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("references_project_idx").on(t.projectId)]
)

export const messages = pgTable(
  "messages",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    role: text("role").notNull(),
    parts: jsonb("parts").notNull(), // AI SDK UIMessage parts
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (t) => [index("messages_project_idx").on(t.projectId)]
)

export const projectsRelations = relations(projects, ({ one, many }) => ({
  user: one(user, { fields: [projects.userId], references: [user.id] }),
  resources: many(resources),
  sections: many(sections),
  references: many(references),
  messages: many(messages),
}))

export const resourcesRelations = relations(resources, ({ one, many }) => ({
  project: one(projects, {
    fields: [resources.projectId],
    references: [projects.id],
  }),
  chunks: many(chunks),
}))

export const chunksRelations = relations(chunks, ({ one }) => ({
  resource: one(resources, {
    fields: [chunks.resourceId],
    references: [resources.id],
  }),
  project: one(projects, {
    fields: [chunks.projectId],
    references: [projects.id],
  }),
}))

export const sectionsRelations = relations(sections, ({ one }) => ({
  project: one(projects, {
    fields: [sections.projectId],
    references: [projects.id],
  }),
}))

export type Project = typeof projects.$inferSelect
export type NewProject = typeof projects.$inferInsert
export type Resource = typeof resources.$inferSelect
export type NewResource = typeof resources.$inferInsert
export type Chunk = typeof chunks.$inferSelect
export type Section = typeof sections.$inferSelect
