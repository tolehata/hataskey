/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as fs from 'fs/promises';
import * as path from 'node:path';
import MagicString from 'magic-string';
import { collectModifications } from './locale-inliner/collect-modifications.js';
import { applyWithLocale } from './locale-inliner/apply-with-locale.js';
import { blankLogger } from './logger.js';
import type { Logger } from './logger.js';
import type { Locale } from '../../locales/index.js';
import type { Manifest as ViteManifest } from 'vite';

export class LocaleInliner {
	outputDir: string;
	scriptsDir: string;
	i18nFile: string;
	i18nFileName: string;
	/** 旗鯖fork: i18n の入口のファイルと、実体の入った塊（vite 8 では別のファイルに分かれる） */
	i18nFileNames: string[];
	manifest: ViteManifest;
	logger: Logger;
	chunks: ScriptChunk[];

	static async create(options: {
		outputDir: string,
		scriptsDir: string,
		i18nFile: string,
		logger: Logger,
	}): Promise<LocaleInliner> {
		const manifest: ViteManifest = JSON.parse(await fs.readFile(`${options.outputDir}/manifest.json`, 'utf-8'));
		return new LocaleInliner({ ...options, manifest });
	}

	constructor(options: {
		outputDir: string,
		scriptsDir: string,
		i18nFile: string,
		manifest: ViteManifest,
		logger: Logger,
	}) {
		this.outputDir = options.outputDir;
		this.scriptsDir = options.scriptsDir;
		this.i18nFile = options.i18nFile;
		this.i18nFileName = this.stripScriptDir(options.manifest[this.i18nFile].file);
		const i18nChunk = options.manifest[this.i18nFile];
		this.i18nFileNames = [i18nChunk, ...(i18nChunk.imports ?? []).map(key => options.manifest[key]).filter(chunk => chunk.name === i18nChunk.name)]
			.map(chunk => this.stripScriptDir(chunk.file));
		this.manifest = options.manifest;
		this.logger = options.logger;
		this.chunks = Object.values(options.manifest).filter(chunk => this.isScriptFile(chunk.file)).map(chunk => ({
			fileName: this.stripScriptDir(chunk.file),
			chunkName: chunk.name,
		}));
	}

	async loadFiles() {
		await Promise.all(this.chunks.map(async chunk => {
			const filePath = path.join(this.outputDir, this.scriptsDir, chunk.fileName);
			chunk.sourceCode = await fs.readFile(filePath, 'utf-8');
		}));
	}

	collectsModifications() {
		for (const chunk of this.chunks) {
			if (chunk.sourceCode == null) {
				throw new Error(`Source code for ${chunk.fileName} is not loaded.`);
			}
			const fileLogger = this.logger.prefixed(`${chunk.fileName} (${chunk.chunkName}): `);
			chunk.modifications = collectModifications(chunk.sourceCode, chunk.fileName, fileLogger, this);
		}
	}

	/**
	 * 旗鯖fork: 訳を埋めたあと、i18n の実体（全部の訳が入る）をまだ読む塊だけに import を残した manifest に直す。
	 * サーバーはこの一覧を見て、起動に要る JS を先に頼む。入口から実体に届くなら、毎回の起動に全部の訳が入ってしまうので誤りにする。
	 */
	async updateManifest(entry: string) {
		const i18nKeys = new Set(Object.keys(this.manifest).filter(key => this.i18nFileNames.some(name => this.manifest[key].file === `${this.scriptsDir}/${name}`)));
		// 外す import を除いた中身で見る
		const sources = new Map(this.chunks.map(chunk => {
			const source = new MagicString(chunk.sourceCode ?? '');
			for (const item of chunk.modifications ?? []) if (item.type === 'delete') source.remove(item.begin, item.end);
			return [`${this.scriptsDir}/${chunk.fileName}`, source.toString()];
		}));
		for (const [key, chunk] of Object.entries(this.manifest)) {
			if (chunk.imports == null || i18nKeys.has(key)) continue;
			const source = sources.get(chunk.file) ?? '';
			chunk.imports = chunk.imports.filter(id => !i18nKeys.has(id) || source.includes(`"./${this.stripScriptDir(this.manifest[id].file)}"`));
		}

		const wholeLocale = Object.values(this.manifest).filter(chunk => chunk.imports?.some(id => i18nKeys.has(id))).map(chunk => chunk.name ?? chunk.file);
		if (wholeLocale.length > 0) this.logger.info(`Chunks that still load the whole locale: ${wholeLocale.join(', ')}`);

		const from = new Map<string, string | null>([[entry, null]]);
		for (const key of from.keys()) {
			if (i18nKeys.has(key)) {
				const route: string[] = [];
				for (let at: string | null = key; at != null; at = from.get(at) ?? null) route.unshift(`${this.manifest[at].file} (${this.manifest[at].name})`);
				this.logger.error(`The whole locale is loaded at startup: ${route.join(' -> ')}`);
				break;
			}
			for (const id of this.manifest[key].imports ?? []) if (!from.has(id)) from.set(id, key);
		}
		await fs.writeFile(path.join(this.outputDir, 'manifest.json'), JSON.stringify(this.manifest, null, 2));
	}

	async saveAllLocales(locales: Record<string, Locale>) {
		const localeNames = Object.keys(locales);
		for (const localeName of localeNames) {
			this.logger.info(`Creating bundle for ${localeName}`);
			await this.saveLocale(localeName, locales[localeName]);
		}
		this.logger.info('Done');
	}

	async saveLocale(localeName: string, localeJson: Locale) {
		// create directory
		await fs.mkdir(path.join(this.outputDir, localeName), { recursive: true });
		const localeLogger = localeName === 'ja-JP' ? this.logger : blankLogger; // we want to log for single locale only
		for (const chunk of this.chunks) {
			if (chunk.sourceCode == null || !chunk.modifications) {
				throw new Error(`Source code or modifications for ${chunk.fileName} is not available.`);
			}
			const fileLogger = localeLogger.prefixed(`${chunk.fileName} (${chunk.chunkName}): `);
			const magicString = new MagicString(chunk.sourceCode);
			applyWithLocale(magicString, chunk.modifications, localeName, localeJson, fileLogger);

			// 旗鯖fork: 訳の入らない塊はどの言語でも元と同じなので、写しを作らず元のファイルへのハードリンクにする（作れない所では写す）
			const output = magicString.toString();
			const outputPath = path.join(this.outputDir, localeName, chunk.fileName);
			await fs.rm(outputPath, { force: true }); // 前の build のリンクに書くと、元のファイルまで書き換わる
			const linked = output === chunk.sourceCode
				&& await fs.link(path.join(this.outputDir, this.scriptsDir, chunk.fileName), outputPath).then(() => true, () => false);
			if (!linked) await fs.writeFile(outputPath, output);
		}
	}

	isScriptFile(fileName: string) {
		return fileName.startsWith(this.scriptsDir + '/') && fileName.endsWith('.js');
	}

	stripScriptDir(fileName: string) {
		if (!fileName.startsWith(this.scriptsDir + '/')) {
			throw new Error(`${fileName} does not start with ${this.scriptsDir}/`);
		}
		return fileName.slice(this.scriptsDir.length + 1);
	}
}

interface ScriptChunk {
	fileName: string;
	chunkName?: string;
	sourceCode?: string;
	modifications?: TextModification[];
}

export type TextModification = {
	type: 'delete';
	begin: number;
	end: number;
	localizedOnly: boolean;
} | {
	// can be used later to insert '../scripts' for common files
	type: 'insert';
	begin: number;
	text: string;
	localizedOnly: boolean;
} | {
	type: 'replace';
	begin: number;
	end: number;
	text: string;
	localizedOnly: boolean;
} | {
	type: 'localized';
	begin: number;
	end: number;
	localizationKey: string[];
	/** 旗鯖fork: 鍵を 1 つずつ足した所までの終わりの位置 */
	keyEnds?: number[];
	localizedOnly: true;
} | {
	type: 'parameterized-function';
	begin: number;
	end: number;
	localizationKey: string[];
	/** 旗鯖fork: 鍵を 1 つずつ足した所までの終わりの位置 */
	keyEnds?: number[];
	localizedOnly: true;
} | {
	type: 'locale-name';
	begin: number;
	end: number;
	literal: boolean;
	localizedOnly: true;
} | {
	type: 'locale-json';
	begin: number;
	end: number;
	localizedOnly: true;
};
