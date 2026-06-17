import { defineConfig } from "drizzle-kit"

// Load DATABASE_URL (and friends) from .env so db:* scripts work directly.
try {
  process.loadEnvFile()
} catch {
  // Fall back to ambient environment variables.
}

export default defineConfig({
  schema: "./src/db/schema",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: {
    url: process.env.DATABASE_URL!,
  },
})
