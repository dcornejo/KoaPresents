/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './test',
  testMatch: '**/*.spec.ts',
  use: {
    baseURL: 'http://127.0.0.1:4193',
    viewport: { width: 1440, height: 900 },
    channel: process.env.CHROME_CHANNEL || undefined
  },
  webServer: {
    command: 'node test/browser-server.mjs',
    url: 'http://127.0.0.1:4193',
    reuseExistingServer: false
  }
});
