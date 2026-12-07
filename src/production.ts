/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { emptyLive, productionSchema, validateProduction, type State } from './model.js';
import { maxMediaBytes, validMediaBytes } from './media-files.js';

export const maxProductionBytes = 1024 * 1024 * 1024;
const maxManifestBytes = 24 * 1024 * 1024;
const applicationId = 0x4b4f4150;
const schemaVersion = 1;
const tables = {
  manifest: 'CREATE TABLE manifest (json TEXT NOT NULL)',
  media: 'CREATE TABLE media (id TEXT PRIMARY KEY, mime TEXT NOT NULL, bytes BLOB NOT NULL)',
  font_faces: 'CREATE TABLE font_faces (font_id TEXT NOT NULL, position INTEGER NOT NULL, style TEXT NOT NULL, weight TEXT NOT NULL, unicode_range TEXT NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY (font_id, position))'
};

function sectionOf(state: State) {
  const { decks, playlists, assets, fontLibrary, settings } = state;
  return { decks, playlists, assets, fontLibrary, settings };
}

function copyMedia(source: DatabaseSync, target: DatabaseSync, state: Pick<State, 'assets'>) {
  const read = source.prepare('SELECT mime, bytes FROM media WHERE id = ? AND length(bytes) BETWEEN 1 AND ?');
  const insert = target.prepare('INSERT INTO media VALUES (?, ?, ?)');
  for (const asset of state.assets) {
    if (asset.source) continue;
    const row = read.get(asset.id, maxMediaBytes);
    const blob = row?.bytes;
    if (row?.mime !== asset.mime || !(blob instanceof Uint8Array) || blob.byteLength !== asset.size ||
      !validMediaBytes(asset.mime, Buffer.from(blob.buffer, blob.byteOffset, blob.byteLength))) {
      throw new Error(`Missing or invalid media file: ${asset.name}.`);
    }
    insert.run(asset.id, asset.mime, blob);
  }
}

function copyFonts(source: DatabaseSync, target: DatabaseSync, state: Pick<State, 'fontLibrary'>) {
  const records = source.prepare(`SELECT position, style, weight, unicode_range, length(bytes) AS size
    FROM font_faces WHERE font_id = ? ORDER BY position LIMIT 65`);
  const face = source.prepare('SELECT bytes FROM font_faces WHERE font_id = ? AND position = ? AND length(bytes) <= 1048576');
  const insert = target.prepare('INSERT INTO font_faces VALUES (?, ?, ?, ?, ?, ?)');
  for (const font of state.fontLibrary) {
    const rows = records.all(font.id);
    if (!rows.length || rows.length > 64) throw new Error(`Missing or invalid font files: ${font.family}.`);
    rows.forEach((row, index) => {
      const { position, style, weight, unicode_range: range, size } = row;
      if (position !== index || (style !== 'normal' && style !== 'italic') ||
        typeof weight !== 'string' || !/^\d{3}(?: \d{3})?$/.test(weight) ||
        typeof range !== 'string' || range.length > 4096 ||
        !/^(?:U\+[0-9a-f?]{1,6}(?:-[0-9a-f]{1,6})?(?:,\s*U\+[0-9a-f?]{1,6}(?:-[0-9a-f]{1,6})?)*)?$/i.test(range) ||
        typeof size !== 'number' || size < 4 || size > 1024 * 1024) {
        throw new Error(`Invalid font file metadata: ${font.family}.`);
      }
      const bytes = face.get(font.id, index)?.bytes;
      if (!(bytes instanceof Uint8Array) || Buffer.from(bytes.subarray(0, 4)).toString('ascii') !== 'wOF2') {
        throw new Error(`Invalid font file: ${font.family}.`);
      }
      insert.run(font.id, position, style, weight, range, bytes);
    });
  }
}

export function writeProduction(source: DatabaseSync, state: State, filename: string) {
  const archive = new DatabaseSync(filename);
  try {
    const production = sectionOf(state);
    const manifest = JSON.stringify(production);
    if (Buffer.byteLength(manifest) > maxManifestBytes) throw new Error('The production manifest exceeds the size limit.');
    archive.exec(`PRAGMA page_size = 4096; PRAGMA max_page_count = ${maxProductionBytes / 4096}; PRAGMA application_id = ${applicationId}; PRAGMA user_version = ${schemaVersion}; BEGIN;`);
    for (const sql of Object.values(tables)) archive.exec(sql);
    archive.prepare('INSERT INTO manifest VALUES (?)').run(manifest);
    copyMedia(source, archive, production);
    copyFonts(source, archive, production);
    archive.exec('COMMIT');
  } finally {
    archive.close();
  }
}

export function restoreProduction(target: DatabaseSync, filename: string, previous: State): State {
  const archive = new DatabaseSync(filename, { readOnly: true });
  try {
    archive.exec('PRAGMA trusted_schema = OFF; PRAGMA query_only = ON;');
    const version = archive.prepare('PRAGMA user_version').get()?.user_version;
    const id = archive.prepare('PRAGMA application_id').get()?.application_id;
    if (id !== applicationId || version !== schemaVersion) throw new Error('Choose a supported KoaPresents production file.');
    for (const [name, sql] of Object.entries(tables)) {
      const schema = archive.prepare('SELECT type, sql FROM sqlite_schema WHERE name = ?').get(name);
      if (schema?.type !== 'table' || schema.sql !== sql) throw new Error('The production file has an invalid structure.');
    }
    const rows = archive.prepare('SELECT json FROM manifest WHERE length(CAST(json AS BLOB)) <= ? LIMIT 2').all(maxManifestBytes);
    if (rows.length !== 1 || typeof rows[0].json !== 'string') throw new Error('The production manifest is missing or too large.');
    const parsed = productionSchema.safeParse(JSON.parse(rows[0].json));
    if (!parsed.success) throw new Error('The production contains invalid presentations, media, fonts, or settings.');
    validateProduction(parsed.data);
    const next: State = {
      ...parsed.data, productionId: randomUUID(), revision: previous.revision + 1, live: emptyLive()
    };

    target.exec('BEGIN IMMEDIATE;');
    try {
      target.exec('DELETE FROM media; DELETE FROM font_faces;');
      copyMedia(archive, target, next);
      copyFonts(archive, target, next);
      target.prepare('UPDATE show_state SET json = ? WHERE id = 1').run(JSON.stringify(next));
      target.exec('COMMIT');
    } catch (error) {
      target.exec('ROLLBACK');
      throw error;
    }
    return next;
  } finally {
    archive.close();
  }
}
