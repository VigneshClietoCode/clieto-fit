import assert from "node:assert/strict";
import test from "node:test";
import { readImageUpload } from "./image-upload";

const validPng = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=",
  "base64",
);

function imageRequest(fieldName: string, fileName: string, mimeType: string, bytes: Buffer): Request {
  const form = new FormData();
  const blobBytes = new Uint8Array(new ArrayBuffer(bytes.byteLength));
  blobBytes.set(bytes);
  form.append(fieldName, new Blob([blobBytes], { type: mimeType }), fileName);
  return new Request("https://api.example/upload", { method: "PUT", body: form });
}

function webpExtendedHeaderOnly(): Buffer {
  const bytes = Buffer.alloc(30);
  bytes.write("RIFF", 0, "ascii");
  bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write("WEBP", 8, "ascii");
  bytes.write("VP8X", 12, "ascii");
  bytes.writeUInt32LE(10, 16);
  return bytes;
}

function jpegHeadersWithoutScanData(): Buffer {
  return Buffer.from([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00,
    0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00,
    0xff, 0xd9,
  ]);
}

test("image upload validation preserves safe filenames and checks bytes, extension, and MIME", async () => {
  const image = await readImageUpload(
    imageRequest("photo", "Portrait (1).png", "image/png", validPng),
    "photo",
    "Profile photo",
  );

  assert.equal(image.fileName, "Portrait (1).png");
  assert.equal(image.contentType, "image/png");
  assert.deepEqual(image.bytes, validPng);

  await assert.rejects(
    readImageUpload(
      imageRequest("photo", "portrait.jpg", "image/jpeg", validPng),
      "photo",
      "Profile photo",
    ),
    /extension does not match/,
  );
  await assert.rejects(
    readImageUpload(
      imageRequest("photo", "portrait.png", "image/jpeg", validPng),
      "photo",
      "Profile photo",
    ),
    /MIME type does not match/,
  );
  await assert.rejects(
    readImageUpload(
      imageRequest("photo", "../portrait.png", "image/png", validPng),
      "photo",
      "Profile photo",
    ),
    /filename containing/,
  );
});

test("image upload validation rejects truncated images", async () => {
  await assert.rejects(
    readImageUpload(
      imageRequest(
        "logo",
        "gym-logo.png",
        "image/png",
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      ),
      "logo",
      "Logo",
    ),
    /not a valid PNG/,
  );
});

test("image upload validation rejects a WebP container with no image data", async () => {
  await assert.rejects(
    readImageUpload(
      imageRequest("logo", "gym-logo.webp", "image/webp", webpExtendedHeaderOnly()),
      "logo",
      "Logo",
    ),
    /not a valid PNG, JPEG, or WebP image/,
  );
});

test("image upload validation rejects JPEG headers without image scan data", async () => {
  await assert.rejects(
    readImageUpload(
      imageRequest("logo", "gym-logo.jpg", "image/jpeg", jpegHeadersWithoutScanData()),
      "logo",
      "Logo",
    ),
    /not a valid PNG, JPEG, or WebP image/,
  );
});

test("image upload validation rejects corrupted PNG chunks and enforces the configured size", async () => {
  const corruptedPng = Buffer.from(validPng);
  corruptedPng[corruptedPng.length - 1] ^= 1;
  await assert.rejects(
    readImageUpload(
      imageRequest("logo", "gym-logo.png", "image/png", corruptedPng),
      "logo",
      "Logo",
    ),
    /not a valid PNG/,
  );

  const previousLimit = process.env.GYM_IMAGE_MAX_BYTES;
  process.env.GYM_IMAGE_MAX_BYTES = "32";
  try {
    await assert.rejects(
      readImageUpload(
        imageRequest("logo", "gym-logo.png", "image/png", validPng),
        "logo",
        "Logo",
      ),
      /must be between 1 byte and 32 bytes/,
    );
  } finally {
    if (previousLimit === undefined) delete process.env.GYM_IMAGE_MAX_BYTES;
    else process.env.GYM_IMAGE_MAX_BYTES = previousLimit;
  }
});
