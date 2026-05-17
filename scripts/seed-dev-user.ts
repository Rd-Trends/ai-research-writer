import { eq } from "drizzle-orm"
import { auth } from "@/lib/auth"
import { db } from "@/db"
import { user } from "@/db/schema"
import { DEV_USER } from "@/lib/dev-credentials"

async function seedDevUser() {
  const existing = await db.query.user.findFirst({
    where: eq(user.email, DEV_USER.email),
  })

  if (existing) {
    console.log(`Dev user already exists: ${DEV_USER.email}`)
    return
  }

  await auth.api.signUpEmail({
    body: {
      name: DEV_USER.name,
      email: DEV_USER.email,
      password: DEV_USER.password,
    },
  })

  console.log(`Created dev user: ${DEV_USER.email}`)
}

seedDevUser()
  .then(() => process.exit(0))
  .catch((error: unknown) => {
    console.error("Failed to seed dev user:", error)
    process.exit(1)
  })
