/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const directory = mkdtempSync(join(tmpdir(), 'koapresents-browser-'));
execFileSync(process.execPath, ['build/create-admin.js', 'test-admin'], {
  env: { ...process.env, DATA_DIR: directory, KOAPRESENTS_ADMIN_PASSWORD: 'fixture-admin-password' }
});
const child = spawn(process.execPath, ['build/server.js'], {
  env: { ...process.env, HOST: '127.0.0.1', PORT: '4193', DATA_DIR: directory },
  stdio: 'inherit'
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
child.on('exit', code => { process.exitCode = code ?? 1; });
process.on('exit', () => rmSync(directory, { recursive: true, force: true }));
