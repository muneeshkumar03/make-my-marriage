import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main() {
  const { getDatabase, getMongoClient } = await import("../src/infrastructure/mongodb/client");
  const { collections } = await import("../src/infrastructure/mongodb/collections");
  try {
    const db = await getDatabase();
    const users = db.collection<{ _id: string; email?: string; emailNormalized?: string }>(collections.users)
      .find({}, { projection: { email: 1, emailNormalized: 1 } });
    const groups = new Map<string, string[]>();
    let count = 0;
    let noncanonical = 0;
    let missing = 0;
    for await (const user of users) {
      count++;
      const email = typeof user.emailNormalized === "string" && user.emailNormalized.trim()
        ? user.emailNormalized : user.email;
      if (typeof email !== "string" || !email.trim()) { missing++; continue; }
      const normalized = email.trim().toLowerCase();
      if (user.emailNormalized !== normalized) noncanonical++;
      groups.set(normalized, [...(groups.get(normalized) ?? []), user._id]);
    }
    const duplicates = [...groups.values()].filter((ids) => ids.length > 1);
    console.info(`Accounts: ${count}; duplicate groups: ${duplicates.length}; noncanonical normalized fields: ${noncanonical}; missing emails: ${missing}`);
    for (const ids of duplicates) console.info("Duplicate account IDs:", ids.join(", "));
    console.info("Read-only audit. Review memberships and sessions before any manual reconciliation.");
    if (duplicates.length || noncanonical || missing) process.exitCode = 1;
  } finally {
    await (await getMongoClient().catch(() => null))?.close();
  }
}

main().catch((error: unknown) => {
  console.error("Account audit failed:", error instanceof Error ? error.name : "UnknownError");
  process.exitCode = 1;
});
