import type { ObjectId } from "mongodb";

export type UserRecord = {
  _id: string;
  displayName: string;
  email: string;
  emailNormalized: string;
  status: "active" | "locked" | "disabled";
  passwordCredential: {
    scheme: "scrypt";
    salt: string;
    hash: string;
    parameters: { N: number; r: number; p: number; keyLength: number };
    updatedAt: Date;
  };
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
export type AuthTokenRecord = {
  _id: ObjectId;
  purpose: "password_reset" | "manager_invite" | "admin_invite";
  tokenHash: string;
  userId?: string | null;
  membershipId?: ObjectId;
  emailNormalized: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
};
export type MembershipRecord = {
  _id: ObjectId;
  weddingId: ObjectId;
  userId?: string | null;
  emailNormalized: string;
  role: "admin" | "manager";
  status: "invited" | "active" | "revoked";
  invitedBy?: string | null;
  activatedAt?: Date | null;
  revokedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
};
