import { loadEnvConfig } from "@next/env";
import { createInterface, emitKeypressEvents } from "node:readline";
import { ObjectId } from "mongodb";
import type { MembershipRecord, UserRecord } from "../src/modules/auth/types";
import type { WeddingRecord } from "../src/modules/weddings/types";

loadEnvConfig(process.cwd());

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function isValidEmail(email: string) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function question(prompt: string) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  return new Promise<string>((resolve) => {
    rl.question(prompt, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function secret(prompt: string) {
  if (!process.stdin.isTTY) {
    throw new Error("Run this command from an interactive terminal.");
  }
  const input = process.stdin as NodeJS.ReadStream;
  process.stdout.write(prompt);
  emitKeypressEvents(input);
  const wasRaw = input.isRaw;
  input.setRawMode(true);
  input.resume();

  return new Promise<string>((resolve, reject) => {
    let value = "";
    const onKeypress = (
      character: string,
      key: { name?: string; ctrl?: boolean },
    ) => {
      if (key.ctrl && key.name === "c") {
        input.off("keypress", onKeypress);
        input.setRawMode(wasRaw ?? false);
        process.stdout.write("\n");
        reject(new Error("Bootstrap cancelled."));
        return;
      }
      if (key.name === "return" || key.name === "enter") {
        input.off("keypress", onKeypress);
        input.setRawMode(wasRaw ?? false);
        process.stdout.write("\n");
        resolve(value);
        return;
      }
      if (key.name === "backspace") {
        value = value.slice(0, -1);
        return;
      }
      if (
        !key.ctrl &&
        character &&
        character.length === 1 &&
        value.length < 1024
      ) {
        value += character;
      }
    };
    input.on("keypress", onKeypress);
  });
}

async function promptAdmin(index: number) {
  const displayName = await question(`Admin ${index} name: `);
  if (!displayName || displayName.length > 100) {
    throw new Error("Admin names must be between 1 and 100 characters.");
  }
  const email = normalizeEmail(await question(`Admin ${index} email: `));
  if (!isValidEmail(email)) throw new Error("Enter a valid email address.");
  const password = await secret(`Admin ${index} password (12+ characters): `);
  if (password.length < 12) {
    throw new Error("Admin passwords must contain at least 12 characters.");
  }
  const confirmation = await secret("Confirm password: ");
  if (confirmation !== password) throw new Error("Passwords did not match.");
  return { displayName, email, password };
}

async function main() {
  const { derivePassword, createOpaqueToken } =
    await import("../src/modules/auth/credentials");
  const { collections } =
    await import("../src/infrastructure/mongodb/collections");
  const { getMongoClient } =
    await import("../src/infrastructure/mongodb/client");

  if (!process.env.MONGODB_URI) {
    throw new Error("Set MONGODB_URI in .env.local or the environment first.");
  }
  const workspaceName =
    (await question("Workspace name [Uma & Muneesh]: ")) || "Uma & Muneesh";
  const slug =
    (await question("Public wedding slug [uma-muneesh]: ")) || "uma-muneesh";
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 80) {
    throw new Error(
      "Use a lowercase URL slug with letters, numbers, and hyphens.",
    );
  }
  const timeZone =
    (await question("Wedding time zone [Asia/Kolkata]: ")) || "Asia/Kolkata";
  try {
    new Intl.DateTimeFormat("en", { timeZone });
  } catch {
    throw new Error("Enter a valid IANA time zone.");
  }
  const currency = (
    (await question("Currency [INR]: ")) || "INR"
  ).toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new Error("Enter a three-letter currency code.");
  }
  const firstAdmin = await promptAdmin(1);
  const secondAdmin = await promptAdmin(2);
  if (firstAdmin.email === secondAdmin.email) {
    throw new Error("Each Admin account needs a unique email address.");
  }
  const confirmed = await question(
    "Create this workspace and both Admin accounts? Type yes: ",
  );
  if (confirmed.toLowerCase() !== "yes")
    throw new Error("Bootstrap cancelled.");

  const client = await getMongoClient();
  try {
    const db = client.db(process.env.MONGODB_DATABASE || "wedding_platform");
    const users = db.collection<UserRecord>(collections.users);
    const weddings = db.collection<WeddingRecord>(collections.weddings);
    const memberships = db.collection<MembershipRecord>(
      collections.memberships,
    );
    const session = client.startSession();
    try {
      await session.withTransaction(async () => {
        const userCount = await users.countDocuments({}, { session });
        const weddingCount = await weddings.countDocuments({}, { session });
        const membershipCount = await memberships.countDocuments(
          {},
          { session },
        );
        if (userCount || weddingCount || membershipCount) {
          throw new Error(
            "Bootstrap only runs on an empty account/workspace database.",
          );
        }

        const now = new Date();
        const weddingId = new ObjectId();
        await weddings.insertOne(
          {
            _id: weddingId,
            name: workspaceName,
            slug,
            locale: "en",
            timeZone,
            currency,
            lifecycle: "active",
            retentionChoice: "indefinite",
            albumPublicUntil: null,
            archivedAt: null,
            createdAt: now,
            updatedAt: now,
          },
          { session },
        );

        for (const admin of [firstAdmin, secondAdmin]) {
          const userId = `usr_${createOpaqueToken(18)}`;
          const passwordCredential = await derivePassword(admin.password);
          await users.insertOne(
            {
              _id: userId,
              displayName: admin.displayName,
              email: admin.email,
              emailNormalized: admin.email,
              status: "active",
              passwordCredential,
              lastLoginAt: null,
              createdAt: now,
              updatedAt: now,
            },
            { session },
          );
          await memberships.insertOne(
            {
              _id: new ObjectId(),
              weddingId,
              userId,
              emailNormalized: admin.email,
              role: "admin",
              status: "active",
              invitedBy: null,
              createdAt: now,
              updatedAt: now,
              activatedAt: now,
            },
            { session },
          );
        }
      });
    } finally {
      await session.endSession();
    }
  } finally {
    await client.close();
  }
  process.stdout.write(
    "Workspace and two Admin accounts created. Passwords were not displayed.\n",
  );
}

main().catch((error: unknown) => {
  const name = error instanceof Error ? error.name : "UnknownError";
  const message = error instanceof Error ? error.message : "";
  let guidance = "Check the MongoDB connection and reviewed target database.";

  if (message.includes("Bootstrap only runs on an empty account/workspace database")) {
    guidance =
      "The database already contains account or workspace records. Review it before proceeding; this bootstrap will not overwrite them.";
  } else if (
    message.includes("Transaction numbers are only allowed") ||
    message.includes("transactions are not supported")
  ) {
    guidance =
      "The MongoDB deployment does not support transactions. Use a replica set or MongoDB Atlas, then retry.";
  } else if (message.includes("Bootstrap cancelled")) {
    guidance = "Bootstrap was cancelled; no workspace was created.";
  } else if (
    message.includes("Admin names") ||
    message.includes("valid email") ||
    message.includes("password") ||
    message.includes("time zone") ||
    message.includes("currency") ||
    message.includes("slug") ||
    message.includes("MONGODB_URI")
  ) {
    guidance = message;
  } else if (name.includes("ServerSelection") || name.includes("MongoNetwork")) {
    guidance =
      "MongoDB could not be reached. Check the URI, database user permissions, and Atlas network access list.";
  } else if (
    (error as { code?: number } | null)?.code === 11000 ||
    message.includes("E11000")
  ) {
    guidance =
      "MongoDB rejected a duplicate value. Review existing records and indexes before retrying.";
  }

  process.stderr.write(
    `Bootstrap did not complete (${name}). ${guidance} No password was displayed.\n`,
  );
  process.exitCode = 1;
});
