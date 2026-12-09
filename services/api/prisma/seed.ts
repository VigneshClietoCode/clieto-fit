import bcrypt from "bcryptjs";
import { db } from "../src/lib/db";

async function main() {
  const email = process.env.SEED_PLATFORM_ADMIN_EMAIL?.trim().toLowerCase();
  const name = process.env.SEED_PLATFORM_ADMIN_NAME?.trim();
  const password = process.env.SEED_PLATFORM_ADMIN_PASSWORD;
  if (!email || !name || !password || password.length < 12) {
    throw new Error(
      "Set SEED_PLATFORM_ADMIN_EMAIL, SEED_PLATFORM_ADMIN_NAME, and a 12+ character SEED_PLATFORM_ADMIN_PASSWORD before seeding.",
    );
  }

  const passwordHash = await bcrypt.hash(password, 12);
  await db.user.upsert({
    where: { email },
    update: { name, passwordHash, role: "PLATFORM_ADMIN", status: "ACTIVE", gymId: null },
    create: { email, username: email, name, passwordHash, role: "PLATFORM_ADMIN" },
  });
  console.info("Platform Administrator account is ready.");
}

main()
  .catch((error: unknown) => {
    console.error("Could not seed the Platform Administrator account.", error);
    process.exitCode = 1;
  })
  .finally(async () => db.$disconnect());
