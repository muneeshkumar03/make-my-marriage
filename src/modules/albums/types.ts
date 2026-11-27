export type AlbumRecord = {
  _id: string;
  weddingId: string;
  tokenHash: string;
  publicFrom: Date;
  publicUntil: Date;
  uploadsEnabled: boolean;
  status: "active" | "archived" | "disabled";
};
