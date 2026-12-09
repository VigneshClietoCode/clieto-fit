import path from "node:path";

export const memberPhotoDirectory =
  process.env.MEMBER_PHOTO_STORAGE_DIR?.trim() ||
  path.resolve(process.cwd(), "..", "..", "storage", "member-photos");
