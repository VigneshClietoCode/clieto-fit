import { ApiError } from "@/lib/api";
import { isSafeImageFileName } from "@/lib/branding-storage";

const DEFAULT_MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;

type DetectedImage = {
  contentType: "image/png" | "image/jpeg" | "image/webp";
  extensions: readonly string[];
};

export type ValidatedImageUpload = {
  fileName: string;
  bytes: Buffer;
  contentType: DetectedImage["contentType"];
};

function maxImageBytes(): number {
  const configured = process.env.GYM_IMAGE_MAX_BYTES;
  if (!configured) return DEFAULT_MAX_IMAGE_BYTES;
  const value = Number(configured);
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new Error("GYM_IMAGE_MAX_BYTES must be a positive integer.");
  }
  return value;
}

function maxImageSizeLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} bytes`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace(/\.?0+$/, "")} MB`;
}

function crc32(bytes: Buffer, start: number, end: number): number {
  let crc = 0xffffffff;
  for (let index = start; index < end; index += 1) {
    crc ^= bytes[index];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ ((crc & 1) === 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function validImageDimensions(width: number, height: number): boolean {
  return width > 0 && height > 0 && width * height <= 25_000_000;
}

function hasValidPngStructure(bytes: Buffer): boolean {
  if (bytes.length < 45) return false;
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return false;

  let offset = 8;
  let hasHeader = false;
  let hasImageData = false;
  while (offset + 12 <= bytes.length) {
    const chunkLength = bytes.readUInt32BE(offset);
    const chunkEnd = offset + 12 + chunkLength;
    if (chunkEnd > bytes.length) return false;
    const chunkType = bytes.toString("ascii", offset + 4, offset + 8);
    const expectedCrc = bytes.readUInt32BE(offset + 8 + chunkLength);
    if (crc32(bytes, offset + 4, offset + 8 + chunkLength) !== expectedCrc) return false;

    if (!hasHeader) {
      if (chunkType !== "IHDR" || chunkLength !== 13) return false;
      const width = bytes.readUInt32BE(offset + 8);
      const height = bytes.readUInt32BE(offset + 12);
      if (!validImageDimensions(width, height)) return false;
      hasHeader = true;
    } else if (chunkType === "IHDR") {
      return false;
    }

    if (chunkType === "IDAT") hasImageData = true;
    if (chunkType === "IEND") {
      return chunkLength === 0 && chunkEnd === bytes.length && hasImageData;
    }
    offset = chunkEnd;
  }
  return false;
}

function hasValidJpegStructure(bytes: Buffer): boolean {
  if (
    bytes.length < 12 ||
    bytes[0] !== 0xff ||
    bytes[1] !== 0xd8 ||
    bytes[bytes.length - 2] !== 0xff ||
    bytes[bytes.length - 1] !== 0xd9
  ) {
    return false;
  }

  let offset = 2;
  let hasFrame = false;
  let frameComponents = 0;
  while (offset < bytes.length - 2) {
    if (bytes[offset] !== 0xff) return false;
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset];
    offset += 1;
    if (marker === 0xd9) break;
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 2 > bytes.length - 2) return false;

    const segmentLength = bytes.readUInt16BE(offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.length - 2) return false;
    const isFrameMarker =
      marker === 0xc0 ||
      marker === 0xc1 ||
      marker === 0xc2 ||
      marker === 0xc3 ||
      marker === 0xc5 ||
      marker === 0xc6 ||
      marker === 0xc7 ||
      marker === 0xc9 ||
      marker === 0xca ||
      marker === 0xcb ||
      marker === 0xcd ||
      marker === 0xce ||
      marker === 0xcf;
    if (isFrameMarker) {
      if (segmentLength < 8) return false;
      frameComponents = bytes[offset + 7];
      if (frameComponents === 0 || segmentLength !== 8 + 3 * frameComponents) return false;
      const height = bytes.readUInt16BE(offset + 3);
      const width = bytes.readUInt16BE(offset + 5);
      if (!validImageDimensions(width, height)) return false;
      hasFrame = true;
    }
    if (marker === 0xda) {
      const scanComponents = bytes[offset + 2];
      return (
        hasFrame &&
        scanComponents > 0 &&
        scanComponents <= frameComponents &&
        segmentLength === 6 + 2 * scanComponents &&
        offset + segmentLength < bytes.length - 2
      );
    }
    offset += segmentLength;
  }
  return false;
}

function hasValidWebpImageData(bytes: Buffer, dataOffset: number, dataLength: number): boolean {
  if (dataLength >= 6 && bytes.toString("ascii", dataOffset - 8, dataOffset - 4) === "VP8L") {
    if (bytes[dataOffset] !== 0x2f) return false;
    const width = 1 + (bytes[dataOffset + 1] | ((bytes[dataOffset + 2] & 0x3f) << 8));
    const height =
      1 +
      ((bytes[dataOffset + 2] >>> 6) |
        (bytes[dataOffset + 3] << 2) |
        ((bytes[dataOffset + 4] & 0x0f) << 10));
    return validImageDimensions(width, height);
  }
  if (dataLength >= 11 && bytes.toString("ascii", dataOffset - 8, dataOffset - 4) === "VP8 ") {
    if (
      bytes[dataOffset + 3] !== 0x9d ||
      bytes[dataOffset + 4] !== 0x01 ||
      bytes[dataOffset + 5] !== 0x2a
    ) {
      return false;
    }
    const width = bytes.readUInt16LE(dataOffset + 6) & 0x3fff;
    const height = bytes.readUInt16LE(dataOffset + 8) & 0x3fff;
    return validImageDimensions(width, height);
  }
  return false;
}

function hasValidWebpFrame(bytes: Buffer, frameOffset: number, frameLength: number): boolean {
  if (frameLength < 24) return false;
  let offset = frameOffset + 16;
  const end = frameOffset + frameLength;
  let hasImageData = false;
  while (offset + 8 <= end) {
    const chunkType = bytes.toString("ascii", offset, offset + 4);
    const chunkLength = bytes.readUInt32LE(offset + 4);
    const chunkEnd = offset + 8 + chunkLength + (chunkLength % 2);
    if (chunkEnd > end) return false;
    if (chunkType === "VP8 " || chunkType === "VP8L") {
      if (!hasValidWebpImageData(bytes, offset + 8, chunkLength)) return false;
      hasImageData = true;
    }
    offset = chunkEnd;
  }
  return hasImageData && offset === end;
}

function hasValidWebpStructure(bytes: Buffer): boolean {
  if (
    bytes.length < 20 ||
    bytes.toString("ascii", 0, 4) !== "RIFF" ||
    bytes.readUInt32LE(4) + 8 !== bytes.length ||
    bytes.toString("ascii", 8, 12) !== "WEBP"
  ) {
    return false;
  }

  let offset = 12;
  let hasImageChunk = false;
  let hasExtendedHeader = false;
  while (offset + 8 <= bytes.length) {
    const chunkType = bytes.toString("ascii", offset, offset + 4);
    const chunkLength = bytes.readUInt32LE(offset + 4);
    const chunkEnd = offset + 8 + chunkLength + (chunkLength % 2);
    if (chunkEnd > bytes.length) return false;
    if (chunkType === "VP8X") {
      if (offset !== 12 || chunkLength !== 10) return false;
      const width =
        1 +
        bytes[offset + 12] +
        (bytes[offset + 13] << 8) +
        (bytes[offset + 14] << 16);
      const height =
        1 +
        bytes[offset + 15] +
        (bytes[offset + 16] << 8) +
        (bytes[offset + 17] << 16);
      if (!validImageDimensions(width, height)) return false;
      hasExtendedHeader = true;
    } else if (chunkType === "ANMF") {
      if (!hasExtendedHeader || !hasValidWebpFrame(bytes, offset + 8, chunkLength)) return false;
      hasImageChunk = true;
    } else if (chunkType === "VP8 " || chunkType === "VP8L") {
      if (!hasValidWebpImageData(bytes, offset + 8, chunkLength)) return false;
      hasImageChunk = true;
    }
    offset = chunkEnd;
  }
  return hasImageChunk && offset === bytes.length;
}

function detectImage(bytes: Buffer): DetectedImage | null {
  if (hasValidPngStructure(bytes)) {
    return { contentType: "image/png", extensions: ["png"] };
  }
  if (hasValidJpegStructure(bytes)) {
    return { contentType: "image/jpeg", extensions: ["jpg", "jpeg"] };
  }
  if (hasValidWebpStructure(bytes)) {
    return { contentType: "image/webp", extensions: ["webp"] };
  }
  return null;
}

export async function readImageUpload(
  request: Request,
  fieldName: "logo" | "photo",
  label: "Logo" | "Profile photo",
): Promise<ValidatedImageUpload> {
  const maxBytes = maxImageBytes();
  const maxMultipartBytes = maxBytes + MULTIPART_OVERHEAD_BYTES;
  const invalidFileMessage = `Choose a PNG, JPEG, or WebP ${label.toLowerCase()}.`;
  const maxSizeLabel = maxImageSizeLabel(maxBytes);
  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxMultipartBytes) {
    throw new ApiError(`${label} must not exceed ${maxSizeLabel}.`, 413);
  }

  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(invalidFileMessage, 400);
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxMultipartBytes) {
        await reader.cancel();
        throw new ApiError(`${label} must not exceed ${maxSizeLabel}.`, 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  let form: FormData;
  try {
    form = await new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: Buffer.concat(chunks),
    }).formData();
  } catch {
    throw new ApiError(invalidFileMessage, 400);
  }

  const uploaded = form.get(fieldName);
  if (!uploaded || typeof uploaded === "string") throw new ApiError(invalidFileMessage, 400);
  if (uploaded.size === 0 || uploaded.size > maxBytes) {
    throw new ApiError(`${label} must be between 1 byte and ${maxSizeLabel}.`, 400);
  }
  if (!isSafeImageFileName(uploaded.name)) {
    throw new ApiError("Use a filename containing letters, numbers, spaces, dashes, or underscores.", 400);
  }

  const bytes = Buffer.from(await uploaded.arrayBuffer());
  const image = detectImage(bytes);
  if (!image) throw new ApiError("The selected file is not a valid PNG, JPEG, or WebP image.", 400);
  const extension = uploaded.name.slice(uploaded.name.lastIndexOf(".") + 1).toLowerCase();
  if (!image.extensions.includes(extension)) {
    throw new ApiError("The filename extension does not match the image content.", 400);
  }
  if (uploaded.type.toLowerCase() !== image.contentType) {
    throw new ApiError("The file MIME type does not match the image content.", 400);
  }

  return { fileName: uploaded.name, bytes, contentType: image.contentType };
}
