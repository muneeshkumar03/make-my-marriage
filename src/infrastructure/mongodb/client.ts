import { MongoClient, type Db } from "mongodb";

const uri = process.env.MONGODB_URI;
const configuredDatabase = process.env.MONGODB_DATABASE;
const databaseName = configuredDatabase || "wedding_platform";
let clientPromise: Promise<MongoClient> | undefined;

export async function getMongoClient(): Promise<MongoClient> {
  if (!uri)
    throw new Error(
      "MongoDB is not configured. Set MONGODB_URI to enable persistence.",
    );
  if (!clientPromise) {
    const client = new MongoClient(uri);
    clientPromise = client.connect().catch(async (error: unknown) => {
      // A failed connection must not poison subsequent requests.
      clientPromise = undefined;
      await client.close().catch(() => {});
      throw error;
    });
  }
  return clientPromise;
}

export async function getDatabase(): Promise<Db> {
  return (await getMongoClient()).db(databaseName);
}

/** Private runtime diagnostics only. Never serialize the URI or client options. */
export function databaseDiagnostics(db?: Db) {
  const name = db?.databaseName ?? databaseName;
  return {
    database: /^[a-zA-Z0-9_-]{1,63}$/.test(name) ? name : "[redacted]",
    databaseSource: configuredDatabase ? "MONGODB_DATABASE" : "fallback",
    databaseWhitespace: name.trim() !== name,
    databaseSelected: Boolean(db),
    clusterHost: db?.client.options.srvHost ?? null,
  };
}

export async function checkMongo(): Promise<"connected" | "unavailable"> {
  try {
    await (await getDatabase()).command({ ping: 1 });
    return "connected";
  } catch {
    return "unavailable";
  }
}
