import { MongoClient, type Db } from "mongodb";

const uri = process.env.MONGODB_URI;
const databaseName = process.env.MONGODB_DATABASE || "wedding_platform";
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

export async function checkMongo(): Promise<"connected" | "unavailable"> {
  try {
    await (await getDatabase()).command({ ping: 1 });
    return "connected";
  } catch {
    return "unavailable";
  }
}
