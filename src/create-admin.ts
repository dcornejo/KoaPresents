/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { accounts, newUser } from './accounts.js';

let password = process.env.KOAPRESENTS_ADMIN_PASSWORD ?? process.env.LIVEPRESENTER_ADMIN_PASSWORD;
const username = process.argv[2];
if (username && password === undefined && process.stdin.isTTY) {
  process.stdout.write('Initial admin password (12–128 characters): ');
  const output = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  const prompt = createInterface({ input: process.stdin, output, terminal: true });
  try { password = await prompt.question(''); }
  finally { prompt.close(); process.stdout.write('\n'); }
}
const parsed = newUser.safeParse({ username, password, permissions: ['admin', 'edit', 'run'] });
if (!parsed.success) {
  console.error('Use npm run create-admin -- <username>. Usernames use 3–40 letters, digits, dots, hyphens, or underscores. Use a 12–128 character password.');
  process.exitCode = 1;
} else {
  const directory = resolve(process.env.DATA_DIR ?? 'data');
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(resolve(directory, 'livepresenter.sqlite'));
  try {
    const user = accounts(db).add(parsed.data, true);
    console.log(`Created initial administrator ${user.username}.`);
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  } finally { db.close(); }
}
