/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type { Config } from '@/config.js';

// バージョンと公開URLはビルド時点では確定していないため、配信側で組み立てる
export function getOpenApiMetadata(config: Pick<Config, 'version' | 'basedMisskeyVersion' | 'apiUrl'>) {
	return {
		openapi: '3.1.0',
		info: {
			// 旗鯖fork: 版と名前は Hataskey のもの
			version: `${config.version} (${config.basedMisskeyVersion})`,
			title: 'Hataskey API',
		},
		externalDocs: {
			description: 'Repository',
			url: 'https://github.com/tolehata/hataskey',
		},
		servers: [{
			url: config.apiUrl,
		}],
	};
}
