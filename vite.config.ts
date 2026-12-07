/*!
 * SPDX-FileCopyrightText: 2026 David Cornejo
 * SPDX-License-Identifier: Apache-2.0
 */

import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const bundledLibraries = ['react', 'react-dom', 'scheduler', 'lucide-react', 'zod'];

export default defineConfig({
  plugins: [{
    name: 'project-license',
    generateBundle(_options, bundle) {
      for (const fileName of ['LICENSE', 'NOTICE']) {
        const source = readFileSync(new URL(fileName, import.meta.url));
        this.emitFile({ type: 'asset', fileName, source });
      }
      for (const library of bundledLibraries) {
        const source = readFileSync(new URL(`node_modules/${library}/LICENSE`, import.meta.url));
        this.emitFile({ type: 'asset', fileName: `third-party-licenses/${library}.txt`, source });
      }
      for (const output of Object.values(bundle)) {
        if (output.type === 'chunk') {
          output.code = '/*! KoaPresents code: Copyright 2026 David Cornejo | Apache-2.0. See NOTICE for third-party licenses. */\n' + output.code;
        }
      }
    }
  }]
});
