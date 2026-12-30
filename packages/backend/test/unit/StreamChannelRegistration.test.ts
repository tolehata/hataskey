/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// ストリームのチャンネルの登録漏れを見つける。漏れると、そのチャンネルだけがつながらない（型チェックでは分からない）。

import { readdirSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const server = new URL('../../src/server/', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, server), 'utf8');
const services = readdirSync(new URL('api/stream/channels/', server)).filter(f => f.endsWith('.ts')).flatMap(file =>
	[...read(`api/stream/channels/${file}`).matchAll(/export class (\w+ChannelService)\b/g)].map(m => ({ name: m[1], path: `channels/${file.replace(/\.ts$/, '.js')}` })));
const moduleSource = read('ServerModule.ts');
const channelsSource = read('api/stream/ChannelsService.ts');
const providers = moduleSource.slice(moduleSource.indexOf('providers: ['), moduleSource.indexOf('exports: ['));

test('チャンネルのファイルを読めている', () => {
	expect(services.length).toBeGreaterThan(20);
});

test.each(services)('$name が ServerModule と ChannelsService に登録されている', ({ name, path }) => {
	const field = name[0].toLowerCase() + name.slice(1);
	expect(moduleSource).toMatch(new RegExp(`import \\{ ${name} \\} from './api/stream/${path}'`));
	expect(providers).toMatch(new RegExp(`^\\t+${name},$`, 'm'));
	expect(channelsSource).toMatch(new RegExp(`import \\{ ${name} \\} from './${path}'`));
	expect(channelsSource).toMatch(new RegExp(`private ${field}: ${name},`));
	expect(channelsSource).toMatch(new RegExp(`case '\\w+': return this\\.${field};`));
});
