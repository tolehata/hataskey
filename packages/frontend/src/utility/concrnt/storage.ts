/* SPDX-License-Identifier: AGPL-3.0-only */

import { createStore, get, set, del, keys, clear, update } from 'idb-keyval';
import type { ConcrntCredential } from './protocol.js';
import type { ConcrntOperation } from './types.js';
import { i18n } from '@/i18n.js';
const storageCopy = i18n.ts._hata._concrnt._storage;

export interface ConcrntSettings {
	enabled: boolean;
	save: 'device' | 'session';
	profile: string;
	notifications: boolean;
	popups: boolean;
	/** 投稿フォームを開いたとき、コンカレントへの同時投稿を最初から入れておく。 */
	crosspostAlways: boolean;
}

export const defaultConcrntSettings = (): ConcrntSettings => ({
	enabled: true, save: 'device', profile: 'main', notifications: true, popups: true, crosspostAlways: false,
});

export function normalizeConcrntSettings(input: Partial<ConcrntSettings> | null | undefined): ConcrntSettings {
	const defaults = defaultConcrntSettings();
	return {
		enabled: typeof input?.enabled === 'boolean' ? input.enabled : defaults.enabled,
		save: input?.save === 'session' ? 'session' : 'device',
		profile: typeof input?.profile === 'string' && input.profile.length > 0 && input.profile.length <= 200 && !/[/?#\\\s]/.test(input.profile) && input.profile !== '.' && input.profile !== '..' ? input.profile : 'main',
		notifications: typeof input?.notifications === 'boolean' ? input.notifications : defaults.notifications,
		popups: typeof input?.popups === 'boolean' ? input.popups : defaults.popups,
		crosspostAlways: typeof input?.crosspostAlways === 'boolean' ? input.crosspostAlways : defaults.crosspostAlways,
	};
}

/** 絵文字パックの中身の写し。絵文字の数と、名前の並びの hash だけ（URL や絵は持たない）。 */
export interface ConcrntEmojiPackSnapshot {
	count: number;
	names: string;
}

export interface ConcrntStorageBackend {
	get<T>(key: string): Promise<T | undefined>;
	set(key: string, value: unknown): Promise<void>;
	delete(key: string): Promise<void>;
	keys(): Promise<string[]>;
	clear(): Promise<void>;
	/** Atomic read/modify/write. The browser implementation uses one IndexedDB transaction. */
	update?<T>(key: string, updater: (previous: T | undefined) => T): Promise<void>;
}

interface EncryptedConnection {
	version: 1;
	key: CryptoKey;
	iv: Uint8Array<ArrayBuffer>;
	cipher: ArrayBuffer;
}

interface ConnectionRecord {
	version: 1;
	settings: ConcrntSettings;
	credential: EncryptedConnection | null;
}

/** 探すの検索語が無いときの並び（コミュニティ・ユーザーごと）。ユーザーに「フォロー中が活発」は無い。 */
export interface ConcrntExploreSort {
	communities?: 'createdAt:desc' | 'followee' | 'activityScore:desc';
	users?: 'createdAt:desc' | 'activityScore:desc';
}

function cleanExploreSort(value: unknown): ConcrntExploreSort {
	const input = value !== null && typeof value === 'object' ? value as Record<string, unknown> : {};
	const result: ConcrntExploreSort = {};
	if (input.communities === 'createdAt:desc' || input.communities === 'followee' || input.communities === 'activityScore:desc') result.communities = input.communities;
	if (input.users === 'createdAt:desc' || input.users === 'activityScore:desc') result.users = input.users;
	return result;
}

const queues = new WeakMap<ConcrntStorageBackend, Promise<unknown>>();

/** Separate database: excluded from preferences, account sync and settings exports. */
function browserBackend(): ConcrntStorageBackend {
	const store = createStore('HataskeyConcrnt', 'private');
	return {
		get: <T>(key: string) => get<T>(key, store),
		set: (key, value) => set(key, value, store),
		delete: key => del(key, store),
		keys: async () => (await keys(store)).filter((key): key is string => typeof key === 'string'),
		clear: () => clear(store),
		update: <T>(key: string, updater: (previous: T | undefined) => T) => update<T>(key, updater, store),
	};
}

/** Encryption prevents plaintext credential export; it does not protect against same-origin script execution. */
export class ConcrntStorage {
	constructor(private readonly backend: ConcrntStorageBackend) {}

	private prefix(owner: string): string {
		if (!owner || owner.length > 600) throw new Error(storageCopy.ownerUnknown);
		return `${encodeURIComponent(owner)}:`;
	}

	private async encrypt(owner: string, credential: ConcrntCredential): Promise<EncryptedConnection> {
		const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
		const iv = crypto.getRandomValues(new Uint8Array(12));
		const cipher = await crypto.subtle.encrypt(
			{ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(owner) }, key,
			new TextEncoder().encode(JSON.stringify(credential)),
		);
		return { version: 1, key, iv, cipher };
	}

	/** Settings and the device credential are replaced together, or neither is replaced. */
	async saveConnection(owner: string, credential: ConcrntCredential | null, settings: ConcrntSettings): Promise<void> {
		const key = `${this.prefix(owner)}connection`;
		const normalized = normalizeConcrntSettings(settings);
		const encrypted = normalized.save === 'device' && credential ? await this.encrypt(owner, credential) : null;
		await this.backend.set(key, { version: 1, settings: normalized, credential: encrypted } satisfies ConnectionRecord);
	}

	private mutate<T>(key: string, updater: (previous: T | undefined) => T): Promise<void> {
		if (this.backend.update) return this.backend.update(key, updater);
		// Memory/test adapters may omit IDB's atomic update. Serialize their shared backend.
		const previous = queues.get(this.backend) ?? Promise.resolve();
		const next = previous.catch(() => {}).then(async () => {
			await this.backend.set(key, updater(await this.backend.get<T>(key)));
		});
		queues.set(this.backend, next);
		return next;
	}

	async saveCredential(owner: string, credential: ConcrntCredential): Promise<void> {
		const encrypted = await this.encrypt(owner, credential);
		await this.mutate<ConnectionRecord>(`${this.prefix(owner)}connection`, previous => ({
			version: 1, settings: { ...normalizeConcrntSettings(previous?.settings), save: 'device' }, credential: encrypted,
		}));
	}

	private async decrypt(owner: string, record: ConnectionRecord | undefined): Promise<ConcrntCredential | null> {
		if (record && record.version !== 1) throw new Error(storageCopy.formatUnknown);
		if (record?.settings?.save === 'session') return null;
		const stored = record?.credential;
		if (!stored) return null;
		if (stored.version !== 1 || !stored.key || !stored.iv || !stored.cipher) throw new Error(storageCopy.unreadable);
		const plain = await crypto.subtle.decrypt(
			{ name: 'AES-GCM', iv: stored.iv, additionalData: new TextEncoder().encode(owner) }, stored.key, stored.cipher,
		);
		const value = JSON.parse(new TextDecoder().decode(plain)) as ConcrntCredential;
		if (typeof value.secret !== 'string' || typeof value.ccid !== 'string' || typeof value.ckid !== 'string' || typeof value.domain !== 'string') {
			throw new Error(storageCopy.unreadable);
		}
		return value;
	}

	async loadCredential(owner: string): Promise<ConcrntCredential | null> {
		return this.decrypt(owner, await this.backend.get<ConnectionRecord>(`${this.prefix(owner)}connection`));
	}

	/** Read both values from the same revision, including while another tab replaces the connection. */
	async loadConnection(owner: string): Promise<{ settings: ConcrntSettings; credential: ConcrntCredential | null }> {
		const record = await this.backend.get<ConnectionRecord>(`${this.prefix(owner)}connection`);
		return { settings: normalizeConcrntSettings(record?.settings), credential: await this.decrypt(owner, record) };
	}

	/**
	 * 旗鯖fork: 接続に関わらない設定だけを、保存されている記録に書き足す（読んで書き換える。資格情報とほかの設定は触らない）。
	 * 記録が無い（つないでいない）ときは何も書かず null を返す。
	 */
	async savePreferences(owner: string, patch: Pick<ConcrntSettings, 'crosspostAlways'>): Promise<ConcrntSettings | null> {
		const key = `${this.prefix(owner)}connection`;
		if (!await this.backend.get<ConnectionRecord>(key)) return null;
		let saved: ConcrntSettings | null = null;
		await this.mutate<ConnectionRecord>(key, (previous) => {
			if (!previous) return previous as unknown as ConnectionRecord;
			saved = normalizeConcrntSettings({ ...previous.settings, crosspostAlways: patch.crosspostAlways });
			return { ...previous, settings: { ...previous.settings, crosspostAlways: saved.crosspostAlways } };
		});
		return saved;
	}

	forgetCredential(owner: string): Promise<void> {
		return this.mutate<ConnectionRecord>(`${this.prefix(owner)}connection`, previous => ({
			version: 1, settings: normalizeConcrntSettings(previous?.settings), credential: null,
		}));
	}

	async loadSettings(owner: string): Promise<ConcrntSettings> {
		const record = await this.backend.get<ConnectionRecord>(`${this.prefix(owner)}connection`);
		if (record && record.version !== 1) throw new Error(storageCopy.formatUnknown);
		return normalizeConcrntSettings(record?.settings);
	}

	saveSettings(owner: string, settings: ConcrntSettings): Promise<void> {
		const normalized = normalizeConcrntSettings(settings);
		return this.mutate<ConnectionRecord>(`${this.prefix(owner)}connection`, previous => ({
			version: 1, settings: normalized, credential: normalized.save === 'device' ? previous?.credential ?? null : null,
		}));
	}

	/**
	 * reopenSteps は、送る前に断られた段・消す対象が残っていた段を、名指しで prepared に戻すときだけ使う（裁定 32・33）。
	 * 戻すのは前の保存で submitting・unknown の段だけで、確かめ済み（confirmed）の段は戻さない。
	 */
	async saveOperation(owner: string, operation: ConcrntOperation, options: { create?: boolean; claimStep?: ConcrntOperation['steps'][number]['id']; reopenSteps?: ConcrntOperation['steps'][number]['id'][] } = {}): Promise<void> {
		// One key per operation avoids lost updates between tabs and keeps unresolved writes until reviewed.
		await this.mutate<ConcrntOperation>(`${this.prefix(owner)}operation:${operation.ccid}:${operation.id}`, previous => {
			if (options.create ? Boolean(previous) : !previous) throw new Error(storageCopy.changed);
			const merged = structuredClone(operation);
			if (previous) {
				if (previous.ccid !== operation.ccid || previous.domain !== operation.domain || previous.type !== operation.type || previous.profile !== operation.profile || previous.createdAt !== operation.createdAt || previous.steps.length !== operation.steps.length || previous.steps.some((step, index) => step.id !== operation.steps[index]?.id || step.document !== operation.steps[index]?.document || step.domain !== operation.steps[index]?.domain)) {
					throw new Error(storageCopy.mismatch);
				}
				if (options.claimStep) {
					const before = previous.steps.find(step => step.id === options.claimStep);
					const after = merged.steps.find(step => step.id === options.claimStep);
					if (before?.state !== 'prepared' || after?.state !== 'submitting') throw new Error(storageCopy.claimed);
				}
				// Do not let a stale tab turn an attempted write into a retryable, unsent write.
				const rank = { prepared: 0, submitting: 1, unknown: 2, confirmed: 3 };
				previous.steps.forEach((step, index) => {
					const reopen = options.reopenSteps?.includes(step.id) && (step.state === 'submitting' || step.state === 'unknown') && merged.steps[index].state === 'prepared';
					if (!reopen && rank[step.state] >= rank[merged.steps[index].state]) merged.steps[index] = structuredClone(step);
				});
			} else if (options.claimStep) throw new Error(storageCopy.missing);
			if (merged.steps.length && merged.steps.every(step => step.state === 'confirmed')) {
				merged.status = 'complete';
				delete merged.error;
			} else if (merged.steps.some(step => step.state === 'confirmed')) merged.status = 'partial';
			else if (merged.steps.some(step => step.state === 'unknown' || step.state === 'submitting')) merged.status = 'unknown';
			return merged;
		});
	}

	/**
	 * 旗鯖fork: 段を持たない記録（同時投稿の待ち）を、前の値を見ながら 1 回の読み書きで変える（ほかのタブの取り消しを上書きしないように）。
	 * change に前の値（無ければ undefined）を渡し、返した値を書く。undefined を返したら変えない。段のある記録は service の saveOperation だけが書く。
	 */
	async changeOperation(owner: string, ccid: string, id: string, change: (previous: ConcrntOperation | undefined) => ConcrntOperation | undefined): Promise<ConcrntOperation> {
		let result: ConcrntOperation | undefined;
		await this.mutate<ConcrntOperation>(`${this.prefix(owner)}operation:${ccid}:${id}`, previous => {
			if (previous && (previous.version !== 1 || previous.steps.length)) throw new Error(storageCopy.mismatch);
			const next = change(previous ? structuredClone(previous) : undefined);
			if (next && (next.version !== 1 || next.ccid !== ccid || next.id !== id || next.steps.length || (previous && (previous.type !== next.type || previous.domain !== next.domain || previous.createdAt !== next.createdAt)))) {
				throw new Error(storageCopy.mismatch);
			}
			result = next ?? previous;
			if (!result) throw new Error(storageCopy.missing);
			return structuredClone(result);
		});
		return result!;
	}

	/**
	 * 旗鯖fork: navigator.locks が無いブラウザで、待ちを送るタブを 1 枚に絞る期限つきの印。
	 * ほかのタブ（holder の違う印）が期限内なら取らずに false。同じ holder なら期限を延ばす。
	 */
	async claimQueueSender(owner: string, holder: string, now: number, ttl: number): Promise<boolean> {
		let claimed = false;
		await this.mutate<{ holder: string; until: number } | undefined>(`${this.prefix(owner)}queueSender`, previous => {
			claimed = !previous || previous.holder === holder || !(previous.until > now);
			return claimed ? { holder, until: now + ttl } : previous;
		});
		return claimed;
	}

	async releaseQueueSender(owner: string, holder: string): Promise<void> {
		await this.mutate<{ holder: string; until: number } | undefined>(`${this.prefix(owner)}queueSender`, previous => previous?.holder === holder ? { holder: '', until: 0 } : previous);
	}

	async loadOperations(owner: string, ccid: string): Promise<ConcrntOperation[]> {
		const prefix = `${this.prefix(owner)}operation:${ccid}:`;
		const entries = await Promise.all((await this.backend.keys()).filter(key => key.startsWith(prefix)).map(key => this.backend.get<ConcrntOperation>(key)));
		return entries.filter((entry): entry is ConcrntOperation => entry?.version === 1 && entry.ccid === ccid)
			.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
	}

	async loadRead(owner: string, ccid: string, profile: string): Promise<string[]> {
		const value = await this.backend.get<unknown>(`${this.prefix(owner)}read:${encodeURIComponent(ccid)}:${encodeURIComponent(profile)}`);
		return Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string').slice(-500) : [];
	}

	async markRead(owner: string, ccid: string, profile: string, uris: string[]): Promise<string[]> {
		let seen: string[] = [];
		await this.mutate<unknown>(`${this.prefix(owner)}read:${encodeURIComponent(ccid)}:${encodeURIComponent(profile)}`, previous => {
			seen = [...new Set([...(Array.isArray(previous) ? previous.filter((id): id is string => typeof id === 'string') : []), ...uris])].slice(-500);
			return seen;
		});
		return seen;
	}

	/** column はデッキの CTL の列の id（列ごとの選び）。省くとナビバーの CTL の選び。 */
	private listSelectionKey(owner: string, ccid: string, profile: string, column?: string): string {
		return `${this.prefix(owner)}list:${encodeURIComponent(ccid)}:${encodeURIComponent(profile)}${column === undefined ? '' : `:column:${encodeURIComponent(column)}`}`;
	}

	async loadListSelection(owner: string, ccid: string, profile: string, column?: string): Promise<string | null> {
		const value = await this.backend.get<unknown>(this.listSelectionKey(owner, ccid, profile, column));
		return typeof value === 'string' ? value : null;
	}

	saveListSelection(owner: string, ccid: string, profile: string, uri: string | null, column?: string): Promise<void> {
		const key = this.listSelectionKey(owner, ccid, profile, column);
		return uri === null ? this.backend.delete(key) : this.backend.set(key, uri);
	}

	/** 旗鯖fork: 探す（設計書 6.10）の検索語が無いときの並び。対象ごと・持ち主ごと。知らない値は無いものとする。 */
	async loadExploreSort(owner: string): Promise<ConcrntExploreSort> {
		return cleanExploreSort(await this.backend.get<unknown>(`${this.prefix(owner)}exploreSort`));
	}

	saveExploreSort(owner: string, value: ConcrntExploreSort): Promise<void> {
		return this.backend.set(`${this.prefix(owner)}exploreSort`, cleanExploreSort(value));
	}

	private emojiPackKey(owner: string, ccid: string, hash: string): string {
		if (!/^[0-9a-f]{1,128}$/.test(hash)) throw new Error('Invalid emoji pack hash');
		return `${this.prefix(owner)}emojipack:${encodeURIComponent(ccid)}:${hash}`;
	}

	/** 絵文字パックの「更新あり」の比べ元（前に読んだときの数と名前の並びの hash）。壊れた値は無いものとする。 */
	async loadEmojiPackSnapshot(owner: string, ccid: string, hash: string): Promise<ConcrntEmojiPackSnapshot | null> {
		const value = await this.backend.get<unknown>(this.emojiPackKey(owner, ccid, hash));
		const snapshot = value !== null && typeof value === 'object' ? value as Partial<ConcrntEmojiPackSnapshot> : null;
		return snapshot && typeof snapshot.count === 'number' && typeof snapshot.names === 'string' ? { count: snapshot.count, names: snapshot.names } : null;
	}

	saveEmojiPackSnapshot(owner: string, ccid: string, hash: string, snapshot: ConcrntEmojiPackSnapshot): Promise<void> {
		return this.backend.set(this.emojiPackKey(owner, ccid, hash), { count: snapshot.count, names: snapshot.names });
	}

	deleteEmojiPackSnapshot(owner: string, ccid: string, hash: string): Promise<void> {
		return this.backend.delete(this.emojiPackKey(owner, ccid, hash));
	}

	async removeOwner(owner: string): Promise<void> {
		const prefix = this.prefix(owner);
		await Promise.all((await this.backend.keys()).filter(key => key.startsWith(prefix)).map(key => this.backend.delete(key)));
	}

	clear(): Promise<void> {
		return this.backend.clear();
	}
}

let storage: ConcrntStorage | undefined;
export function getConcrntStorage(): ConcrntStorage {
	return storage ??= new ConcrntStorage(browserBackend());
}
