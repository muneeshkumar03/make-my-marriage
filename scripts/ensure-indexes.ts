import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main() {
  const { ensureIndexes } =
    await import("../src/infrastructure/mongodb/indexes");
  const { getMongoClient } =
    await import("../src/infrastructure/mongodb/client");

  try {
    await ensureIndexes();
    process.stdout.write("Database indexes are ready.\n");
  } catch (error) {
    const name = error instanceof Error ? error.name : "UnknownError";
    process.stderr.write(
      `Could not create database indexes (${name}). Check MongoDB connectivity and existing records for duplicate values.\n`,
    );
    process.exitCode = 1;
  } finally {
    await (await getMongoClient().catch(() => null))?.close();
  }
}

main().catch((error: unknown) => {
  const name = error instanceof Error ? error.name : "UnknownError";
  process.stderr.write(`Database index setup failed (${name}).\n`);
  process.exitCode = 1;
});
