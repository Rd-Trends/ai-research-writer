import { betterAuth } from "better-auth"
import { drizzleAdapter } from "better-auth/adapters/drizzle"
import { tanstackStartCookies } from "better-auth/tanstack-start"
import { db } from "@/db" // your drizzle instance

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
  }),
  secret: process.env.BETTER_AUTH_SECRET,
  baseURL: process.env.BETTER_AUTH_URL,
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    sendResetPassword: async ({ user, url }) => {
      // TODO: plug in a real email provider (e.g. Resend, Nodemailer)
      console.log(`[Password Reset] Link for ${user.email}: ${url}`)
    },
  },
  plugins: [tanstackStartCookies()], // make sure the tanstackStartCookies() is the last plugin in the array
})
