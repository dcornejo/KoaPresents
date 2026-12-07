/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

export const mediaSignatures: Record<string, (bytes: Buffer) => boolean> = {
  'image/jpeg': bytes => bytes.subarray(0, 3).equals(Buffer.from([255, 216, 255])),
  'image/png': bytes => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
  'image/gif': bytes => ['GIF87a', 'GIF89a'].includes(bytes.toString('ascii', 0, 6)),
  'image/webp': bytes => bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP',
  'video/mp4': bytes => bytes.toString('ascii', 4, 8) === 'ftyp',
  'video/webm': bytes => bytes.subarray(0, 4).equals(Buffer.from([26, 69, 223, 163]))
};
export const maxMediaBytes = 64 * 1024 * 1024;

export function validMediaBytes(mime: string, bytes: Buffer) {
  return bytes.length <= maxMediaBytes && Object.hasOwn(mediaSignatures, mime) && mediaSignatures[mime](bytes);
}
