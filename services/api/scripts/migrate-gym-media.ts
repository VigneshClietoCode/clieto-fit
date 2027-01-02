import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { db, withRequestDatabase } from "../src/lib/db";
import {
  type GymProfileRole,
  createGymLogoStorageKey,
  createGymProfileImageStorageKey,
  imageContentTypeForFileName,
  isSafeGymProfileImageStorageKey,
} from "../src/lib/branding-storage";
import { getR2MediaStorageKeys } from "../src/lib/media-storage";

type MigrationMode = "dry-run" | "apply" | "rollback" | "cleanup";
type RecordKind = "logo" | "profile";
type RecordStatus =
  | "ready"
  | "already-current"
  | "missing-source"
  | "filename-conflict"
  | "target-conflict"
  | "copied"
  | "migrated"
  | "rolled-back"
  | "db-conflict"
  | "cleanup-skipped"
  | "cleaned";

type MigrationRecord = {
  kind: RecordKind;
  id: string;
  userId?: string;
  role?: GymProfileRole;
  gymId: string;
  gymCode: string;
  oldDatabaseKey: string;
  targetKey: string;
  sourceCandidates: string[];
  sourceKey?: string;
  oldObjectKeys: string[];
  status: RecordStatus;
  sha256?: string;
  size?: number;
  note?: string;
};

type MigrationManifest = {
  version: 1;
  generatedAt: string;
  records: MigrationRecord[];
};

const MAX_MIGRATION_IMAGE_BYTES = 25 * 1024 * 1024;

function getMode(args: string[]): MigrationMode {
  const flags = ["--dry-run", "--apply", "--rollback", "--cleanup"];
  const selected = flags.filter((flag) => args.includes(flag));
  if (selected.length > 1) throw new Error("Choose only one migration mode.");
  if (selected.length === 0 || selected[0] === "--dry-run") return "dry-run";
  return selected[0].slice(2) as MigrationMode;
}

function getManifestPath(args: string[]): string {
  const index = args.indexOf("--manifest");
  const value = index >= 0 ? args[index + 1] : undefined;
  if (!value || value.startsWith("--")) {
    throw new Error("Provide a manifest path with --manifest <path>.");
  }
  return path.resolve(process.cwd(), value);
}

function getS3Client(): { client: S3Client; bucket: string } {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET_NAME || "clietofit-media";
  if (!accountId || !accessKeyId || !secretAccessKey) {
    throw new Error(
      "Set R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, and R2_SECRET_ACCESS_KEY for the migration CLI.",
    );
  }
  return {
    client: new S3Client({
      region: "auto",
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      forcePathStyle: true,
      credentials: { accessKeyId, secretAccessKey },
    }),
    bucket,
  };
}

function isNotFound(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if ("$metadata" in error && typeof error.$metadata === "object" && error.$metadata !== null) {
    return "httpStatusCode" in error.$metadata && error.$metadata.httpStatusCode === 404;
  }
  return "name" in error && (error.name === "NotFound" || error.name === "NoSuchKey");
}

async function headObject(
  client: S3Client,
  bucket: string,
  key: string,
): Promise<{ size: number; etag?: string } | null> {
  try {
    const result = await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return { size: result.ContentLength ?? 0, etag: result.ETag };
  } catch (error) {
    if (isNotFound(error)) return null;
    throw error;
  }
}

async function readObject(client: S3Client, bucket: string, key: string) {
  const result = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!result.Body) throw new Error(`R2 object ${key} has no readable body.`);
  if ((result.ContentLength ?? 0) > MAX_MIGRATION_IMAGE_BYTES) {
    throw new Error(`R2 object ${key} exceeds the migration size limit.`);
  }
  const bytes = Buffer.from(await result.Body.transformToByteArray());
  if (bytes.length === 0 || bytes.length > MAX_MIGRATION_IMAGE_BYTES) {
    throw new Error(`R2 object ${key} has an invalid size.`);
  }
  return { bytes, contentType: result.ContentType };
}

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

function imageContentType(key: string): string {
  const fileName = key.slice(key.lastIndexOf("/") + 1);
  const contentType = imageContentTypeForFileName(fileName);
  if (!contentType) throw new Error(`R2 key ${key} has an unsupported image filename.`);
  return contentType;
}

function makePlanRecord(
  kind: RecordKind,
  id: string,
  gymId: string,
  gymCode: string,
  oldDatabaseKey: string,
  userId?: string,
  role?: GymProfileRole,
): MigrationRecord {
  const fileName = oldDatabaseKey.slice(oldDatabaseKey.lastIndexOf("/") + 1);
  let targetKey: string;
  if (kind === "logo") {
    targetKey = createGymLogoStorageKey(gymCode, fileName);
  } else {
    if (!role) throw new Error("A profile role is required to select its target folder.");
    targetKey = createGymProfileImageStorageKey(gymCode, role, fileName);
  }
  const area = kind === "logo"
    ? "logos"
    : role === "ADMIN" && !isSafeGymProfileImageStorageKey(oldDatabaseKey)
      ? "profile-picture"
      : isSafeGymProfileImageStorageKey(oldDatabaseKey)
        ? "gym-profile-images"
        : "member-photos";
  const sourceCandidates = getR2MediaStorageKeys(area, oldDatabaseKey);
  return {
    kind,
    id,
    ...(userId ? { userId } : {}),
    ...(role ? { role } : {}),
    gymId,
    gymCode,
    oldDatabaseKey,
    targetKey,
    sourceCandidates,
    oldObjectKeys: [],
    status: targetKey === oldDatabaseKey ? "already-current" : "ready",
  };
}

async function buildPlan(client: S3Client, bucket: string): Promise<MigrationManifest> {
  const [gyms, profiles] = await Promise.all([
    db.gym.findMany({
      where: { logoUrl: { not: null } },
      select: { id: true, code: true, logoUrl: true },
    }),
    db.memberProfile.findMany({
      where: { profilePhotoKey: { not: null } },
      select: {
        id: true,
        userId: true,
        profilePhotoKey: true,
        user: {
          select: {
            role: true,
            gymId: true,
            gym: { select: { code: true } },
          },
        },
      },
    }),
  ]);

  const records: MigrationRecord[] = [];
  for (const gym of gyms) {
    if (gym.logoUrl) {
      try {
        records.push(makePlanRecord("logo", gym.id, gym.id, gym.code, gym.logoUrl));
      } catch (error) {
        records.push({
          kind: "logo",
          id: gym.id,
          gymId: gym.id,
          gymCode: gym.code,
          oldDatabaseKey: gym.logoUrl,
          targetKey: "",
          sourceCandidates: [],
          oldObjectKeys: [],
          status: "filename-conflict",
          note: error instanceof Error ? error.message : "Unsupported logo filename.",
        });
      }
    }
  }

  for (const profile of profiles) {
    if (!profile.profilePhotoKey) continue;
    const role = profile.user.role;
    const gymCode = profile.user.gym?.code;
    if (
      !profile.user.gymId ||
      !gymCode ||
      (role !== "ADMIN" && role !== "TRAINER" && role !== "USER")
    ) {
      records.push({
        kind: "profile",
        id: profile.id,
        userId: profile.userId,
        gymId: profile.user.gymId ?? "",
        gymCode: gymCode ?? "",
        oldDatabaseKey: profile.profilePhotoKey,
        targetKey: "",
        sourceCandidates: [],
        oldObjectKeys: [],
        status: "filename-conflict",
        note: "The profile does not have an authorized Gym Code and supported role.",
      });
      continue;
    }
    try {
      records.push(
        makePlanRecord(
          "profile",
          profile.id,
          profile.user.gymId,
          gymCode,
          profile.profilePhotoKey,
          profile.userId,
          role,
        ),
      );
    } catch (error) {
      records.push({
        kind: "profile",
        id: profile.id,
        userId: profile.userId,
        gymId: profile.user.gymId,
        gymCode,
        oldDatabaseKey: profile.profilePhotoKey,
        targetKey: "",
        sourceCandidates: [],
        oldObjectKeys: [],
        status: "filename-conflict",
        note: error instanceof Error ? error.message : "Unsupported profile filename.",
      });
    }
  }

  const targetCounts = new Map<string, number>();
  for (const record of records) {
    if (record.targetKey) targetCounts.set(record.targetKey, (targetCounts.get(record.targetKey) ?? 0) + 1);
  }
  for (const record of records) {
    if (record.status === "ready" && (targetCounts.get(record.targetKey) ?? 0) > 1) {
      record.status = "filename-conflict";
      record.note = "Multiple database records resolve to the same target key.";
    }
    if (record.status !== "ready") continue;
    for (const candidate of record.sourceCandidates) {
      if (await headObject(client, bucket, candidate)) record.oldObjectKeys.push(candidate);
    }
    record.sourceKey = record.oldObjectKeys[0];
    if (!record.sourceKey) {
      record.status = "missing-source";
      record.note = "No legacy R2 object was found for this database reference.";
      continue;
    }
    if (await headObject(client, bucket, record.targetKey)) {
      record.status = "target-conflict";
      record.note = "The destination key already exists; it was not overwritten.";
    }
  }
  const sourceCounts = new Map<string, number>();
  for (const record of records) {
    if (record.status === "ready" && record.sourceKey) {
      sourceCounts.set(record.sourceKey, (sourceCounts.get(record.sourceKey) ?? 0) + 1);
    }
  }
  for (const record of records) {
    if (
      record.status === "ready" &&
      record.sourceKey &&
      (sourceCounts.get(record.sourceKey) ?? 0) > 1
    ) {
      record.status = "filename-conflict";
      record.note = "The legacy R2 object is referenced by multiple image records.";
    }
  }

  return { version: 1, generatedAt: new Date().toISOString(), records };
}

async function saveManifest(filePath: string, manifest: MigrationManifest): Promise<void> {
  await mkdir(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.tmp`;
  await writeFile(temporaryPath, `${JSON.stringify(manifest, null, 2)}\n`, {
    encoding: "utf8",
    mode: 0o600,
  });
  await rename(temporaryPath, filePath);
}

async function loadManifest(filePath: string): Promise<MigrationManifest> {
  const manifest = JSON.parse(await readFile(filePath, "utf8")) as MigrationManifest;
  if (manifest.version !== 1 || !Array.isArray(manifest.records)) {
    throw new Error("The migration manifest format is not supported.");
  }
  return manifest;
}

async function copyAndVerify(
  client: S3Client,
  bucket: string,
  record: MigrationRecord,
): Promise<void> {
  if (!record.sourceKey) throw new Error("The migration record has no source object key.");
  const source = await readObject(client, bucket, record.sourceKey);
  const sourceHash = sha256(source.bytes);
  const existingTarget = await headObject(client, bucket, record.targetKey);
  if (existingTarget) {
    const target = await readObject(client, bucket, record.targetKey);
    if (sha256(target.bytes) !== sourceHash) {
      throw new Error(`The destination key ${record.targetKey} contains different data.`);
    }
  } else {
    await client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: record.targetKey,
        Body: source.bytes,
        ContentType: source.contentType || imageContentType(record.targetKey),
        IfNoneMatch: "*",
      }),
    );
    const verified = await readObject(client, bucket, record.targetKey);
    if (sha256(verified.bytes) !== sourceHash) {
      throw new Error(`The destination key ${record.targetKey} failed verification.`);
    }
  }
  record.sha256 = sourceHash;
  record.size = source.bytes.length;
}

async function updateDatabaseReference(
  record: MigrationRecord,
  expectedKey: string,
  nextKey: string,
): Promise<boolean> {
  const result = record.kind === "logo"
    ? await db.gym.updateMany({
        where: { id: record.id, logoUrl: expectedKey },
        data: { logoUrl: nextKey },
      })
    : await db.memberProfile.updateMany({
        where: { id: record.id, profilePhotoKey: expectedKey },
        data: { profilePhotoKey: nextKey },
      });
  return result.count === 1;
}

async function applyMigration(
  client: S3Client,
  bucket: string,
  filePath: string,
  manifest: MigrationManifest,
): Promise<void> {
  for (const record of manifest.records) {
    if (record.status !== "ready" && record.status !== "copied") continue;
    try {
      await copyAndVerify(client, bucket, record);
    } catch (error) {
      record.status = "target-conflict";
      record.note = error instanceof Error ? error.message : "Migration copy failed.";
      await saveManifest(filePath, manifest);
      continue;
    }

    record.status = "copied";
    await saveManifest(filePath, manifest);
    try {
      if (await updateDatabaseReference(record, record.oldDatabaseKey, record.targetKey)) {
        record.status = "migrated";
      } else {
        let currentKey: string | null | undefined;
        if (record.kind === "logo") {
          const current = await db.gym.findUnique({
            where: { id: record.id },
            select: { logoUrl: true },
          });
          currentKey = current?.logoUrl;
        } else {
          const current = await db.memberProfile.findUnique({
              where: { id: record.id },
              select: { profilePhotoKey: true },
            });
          currentKey = current?.profilePhotoKey;
        }
        record.status = currentKey === record.targetKey ? "migrated" : "db-conflict";
        record.note = record.status === "db-conflict"
          ? "The database reference changed; the verified copy was retained for review."
          : undefined;
      }
    } catch (error) {
      record.note = error instanceof Error
        ? `The copy was verified, but the database update failed: ${error.message}`
        : "The copy was verified, but the database update failed.";
      await saveManifest(filePath, manifest);
      throw error;
    }
    await saveManifest(filePath, manifest);
  }
}

async function rollbackMigration(
  filePath: string,
  manifest: MigrationManifest,
): Promise<void> {
  for (const record of manifest.records) {
    if (record.status !== "migrated") continue;
    if (await updateDatabaseReference(record, record.targetKey, record.oldDatabaseKey)) {
      record.status = "rolled-back";
      record.note = "The database reference was restored; copied R2 objects were retained.";
    } else {
      record.status = "db-conflict";
      record.note = "The database reference changed; rollback did not overwrite it.";
    }
    await saveManifest(filePath, manifest);
  }
}

async function hasDatabaseReference(record: MigrationRecord, key: string): Promise<boolean> {
  const [gym, profile] = await Promise.all([
    db.gym.findFirst({ where: { logoUrl: key }, select: { id: true } }),
    db.memberProfile.findFirst({ where: { profilePhotoKey: key }, select: { id: true } }),
  ]);
  return Boolean(gym || profile);
}

async function cleanupLegacyObjects(
  client: S3Client,
  bucket: string,
  filePath: string,
  manifest: MigrationManifest,
): Promise<void> {
  for (const record of manifest.records) {
    if (record.status !== "migrated") continue;
    if (!record.sha256 || !record.sourceKey || !record.oldObjectKeys.length) {
      record.status = "cleanup-skipped";
      record.note = "The migration record has no verified source and target metadata.";
      await saveManifest(filePath, manifest);
      continue;
    }
    if (await hasDatabaseReference(record, record.oldDatabaseKey)) {
      record.status = "cleanup-skipped";
      record.note = "The legacy key is still referenced by a database record.";
      await saveManifest(filePath, manifest);
      continue;
    }
    const target = await readObject(client, bucket, record.targetKey);
    if (sha256(target.bytes) !== record.sha256) {
      record.status = "cleanup-skipped";
      record.note = "The target object no longer matches its verified migration checksum.";
      await saveManifest(filePath, manifest);
      continue;
    }
    for (const key of record.oldObjectKeys) {
      if (
        manifest.records.some(
          (other) =>
            other !== record &&
            (other.targetKey === key ||
              other.oldObjectKeys.includes(key) ||
              other.sourceCandidates.includes(key)),
        )
      ) {
        record.status = "cleanup-skipped";
        record.note = "A legacy object may be referenced by another migration record.";
        break;
      }
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    }
    if (record.status === "migrated") record.status = "cleaned";
    await saveManifest(filePath, manifest);
  }
}

async function run(): Promise<void> {
  const args = process.argv.slice(2);
  const mode = getMode(args);
  const filePath = getManifestPath(args);
  if (mode === "cleanup" && !args.includes("--delete-old")) {
    throw new Error("Legacy deletion requires the explicit --delete-old flag.");
  }

  const storage = mode === "rollback" ? null : getS3Client();
  try {
    await withRequestDatabase(async () => {
      if (mode === "dry-run") {
        if (!storage) throw new Error("The migration R2 client is unavailable.");
        const { client, bucket } = storage;
        const manifest = await buildPlan(client, bucket);
        await saveManifest(filePath, manifest);
        const summary = manifest.records.reduce<Record<string, number>>((counts, record) => {
          counts[record.status] = (counts[record.status] ?? 0) + 1;
          return counts;
        }, {});
        console.log(JSON.stringify({ manifest: filePath, summary }, null, 2));
        return;
      }

      const manifest = await loadManifest(filePath);
      if (mode === "apply") {
        if (!storage) throw new Error("The migration R2 client is unavailable.");
        await applyMigration(storage.client, storage.bucket, filePath, manifest);
      }
      if (mode === "rollback") await rollbackMigration(filePath, manifest);
      if (mode === "cleanup") {
        if (!storage) throw new Error("The migration R2 client is unavailable.");
        await cleanupLegacyObjects(storage.client, storage.bucket, filePath, manifest);
      }
      const summary = manifest.records.reduce<Record<string, number>>((counts, record) => {
        counts[record.status] = (counts[record.status] ?? 0) + 1;
        return counts;
      }, {});
      console.log(JSON.stringify({ mode, manifest: filePath, summary }, null, 2));
      if (
        manifest.records.some((record) =>
          ["target-conflict", "db-conflict", "missing-source", "filename-conflict"].includes(
            record.status,
          ),
        )
      ) {
        throw new Error("Some image migration records need review; see the manifest.");
      }
    });
  } finally {
    storage?.client.destroy();
    await db.$disconnect();
  }
}

run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Gym image migration failed.");
  process.exitCode = 1;
});
