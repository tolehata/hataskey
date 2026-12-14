/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import glob from 'fast-glob';
import walk from 'ignore-walk';
import { create } from 'tar';
import meta from '../package.json' with { type: "json" };

const cwd = fileURLToPath(new URL('..', import.meta.url));
const ignore = [
	'**/.git/**/*',
	'**/*ignore',
	'**/.gitmodules',
	'archive/hanaawase/**',
	// Exclude files you don't want to include in the tarball here
];

export default async function build() {
	const mkdirPromise = mkdir(resolve(cwd, 'built', 'tarball'), { recursive: true });
	const patterns = await walk({ path: cwd, ignoreFiles: ['.gitignore'] });

	const entries = [];
	for await (const entry of glob.stream(patterns, { cwd, ignore, dot: true })) {
		entries.push(entry);
	}

	await mkdirPromise;

	await create({
		cwd,
		gzip: true,
		file: resolve(cwd, 'built', 'tarball', `cherrypick-${meta.version}.tar.gz`),
	}, entries);
}
