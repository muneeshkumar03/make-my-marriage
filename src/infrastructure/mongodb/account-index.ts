import type { Db } from "mongodb";
import { collections } from "./collections";

/** Account creation requires a full unique index to prevent concurrent duplicates. */
export async function hasUniqueAccountEmailIndex(db: Db) {
  try {
    const indexes = await db.collection(collections.users).listIndexes().toArray();
    return indexes.some((index) =>
      index.unique === true &&
      !index.sparse &&
      !index.partialFilterExpression &&
      Object.keys(index.key).length === 1 &&
      index.key.emailNormalized === 1,
    );
  } catch (error) {
    if ((error as { code?: number })?.code === 26) return false;
    throw error;
  }
}
