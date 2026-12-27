/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import * as original from '@concrnt/client';
import viteConfigSource from '../../../vite.config.ts?raw';

const PRIVATE_KEY = '1'.repeat(64);
const STUB = resolve(process.cwd(), 'src/utility/concrnt/libsodium-stub.ts');

let directory = '';
let size = 0;
let bundled: typeof original & { Argon2id: { execute: (password: string, salt: Uint8Array, options: object) => Promise<unknown> } };

// vitest は node_modules の中の読み込みに alias を当てないので、画面の build と同じ alias で束ねたものを読み込んで確かめる
beforeAll(async () => {
	directory = mkdtempSync(join(tmpdir(), 'hata-libsodium-stub-'));
	const client = realpathSync(resolve(process.cwd(), 'node_modules/@concrnt/client/dist/esm/index.js'));
	const entry = join(directory, 'entry.js');
	writeFileSync(entry, `export * from ${JSON.stringify(client)};\nexport { Argon2id } from ${JSON.stringify(createRequire(client).resolve('@cosmjs/crypto'))};\n`);
	const result = await build({
		configFile: false, logLevel: 'silent',
		resolve: { alias: { 'libsodium-wrappers-sumo': STUB } },
		build: { write: false, minify: true, lib: { entry, name: 'concrntClient', formats: ['iife'], fileName: 'client' } },
	});
	const output = (Array.isArray(result) ? result[0] : result) as { output: { type: string; code?: string }[] };
	const code = output.output.find(item => item.type === 'chunk')!.code!;
	size = code.length;
	bundled = new Function(`${code}\nreturn concrntClient;`)();
}, 120_000);

afterAll(() => { if (directory) rmSync(directory, { recursive: true, force: true }); });

describe('libsodium を外したコンカレントの部品', () => {
	test('画面の build は同じ代わりに差し替える', () => {
		expect(viteConfigSource).toContain("'libsodium-wrappers-sumo': __dirname + '/src/utility/concrnt/libsodium-stub.ts'");
	});

	test('読み込んだだけでは失敗せず、libsodium の分だけ小さくなる', () => {
		// 外さないと 1.4MB を超える
		expect(size).toBeLessThan(700_000);
	});

	test('鍵の読み取りと CCID・CKID の計算が、外す前と同じ', () => {
		const key = original.LoadKey(PRIVATE_KEY)!;
		const ccid = original.ComputeCCID(key.publickey);
		const secret = `concrnt-subkey ${PRIVATE_KEY} ${ccid}@social.example`;
		expect(bundled.LoadSubKey(secret)).toEqual(original.LoadSubKey(secret));
		expect(bundled.LoadSubKey(secret)?.ccid).toBe(ccid);
		expect(bundled.ComputeCCID(key.publickey)).toBe(ccid);
		expect(bundled.ComputeCKID(key.publickey)).toBe(original.ComputeCKID(key.publickey));
	});

	test('投稿の署名とサインインの JWT を作れて、外す前の部品と互いに確かめられる', () => {
		const key = original.LoadKey(PRIVATE_KEY)!;
		const ccid = original.ComputeCCID(key.publickey);
		const document = JSON.stringify({ kind: 'record', author: ccid, value: { body: '署名の確認' } });
		const signature = bundled.Sign(PRIVATE_KEY, document);
		expect(signature).toBe(original.Sign(PRIVATE_KEY, document));
		expect(original.ValidateSignature(document, signature, ccid)).toBe(true);
		expect(bundled.ValidateSignature(document, signature, ccid)).toBe(true);
		expect(bundled.ValidateSignature(`${document} `, signature, ccid)).toBe(false);
		const claim = JSON.stringify({ iss: ccid, aud: 'social.example' });
		expect(bundled.SignJWT(claim, PRIVATE_KEY)).toBe(original.SignJWT(claim, PRIVATE_KEY));
		expect(bundled.ParseJWT(bundled.IssueJWT(PRIVATE_KEY, { iss: ccid }))).toMatchObject({ iss: ccid });
	});

	test('外した暗号を呼ぶと、黙って進まずに失敗する', async () => {
		await expect(bundled.Argon2id.execute('password', new Uint8Array(16), { outputLength: 32, opsLimit: 1, memLimitKib: 8 })).rejects.toThrow('libsodium is not bundled');
	});
});
