/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// コンカレントでのログインの引換券。要求の結果は一度しか受け取れないので、
// 続きの操作が要るときは、Redis に短い間だけ置いたこの券をブラウザに渡す。

import { createHash, randomBytes } from 'node:crypto';
import type * as Redis from 'ioredis';
import { hideWriteError } from './store.js';

export type ConcrntIdentity = { ccid: string; name: string | null; domain: string | null };

export type ProofData = {
	'second-factor': { userId: string; ccid: string };
	'identity': ConcrntIdentity;
	'elsewhere': { userId: string; ccid: string };
	/** startedAt は、元の link の要求を始めた時刻（ミリ秒）。そのあとに解除していたら使わせない */
	'move': ConcrntIdentity & { userId: string; startedAt: number };
	/** だれとも連携していない ID を、本人が見て確かめるまでの券。空いていなければ taken になるだけで、move には使えない */
	'link': ConcrntIdentity & { userId: string; startedAt: number };
};

export type ProofKind = keyof ProofData;

/** 種類ごとの期限（秒） */
export const PROOF_TTL: Record<ProofKind, number> = {
	'second-factor': 300,
	'identity': 3600,
	'elsewhere': 300,
	'move': 300,
	'link': 300,
};

const KINDS = Object.keys(PROOF_TTL) as ProofKind[];
// 確かめを許す回数。同時に来ても、これを超えて許さない
const MAX_ATTEMPTS = 5;
const LONGEST_PROOF_TTL = Math.max(...Object.values(PROOF_TTL));
// 数は、どの種類の券より先に消えないようにする（途中で消えて数が戻らないように）
const ATTEMPT_TTL = LONGEST_PROOF_TTL;
// 失効の印には、さらに 300 秒の余裕を足す。失効の直前に始まった issue が印より遅れて券を置いても、
// その券の期限が来るまで印が残る
const DEAD_TTL = LONGEST_PROOF_TTL + 300;
const MAX_TOKEN_LENGTH = 256;
const PREFIX = 'hata:concrnt-signin:proof:';
const ATTEMPT_PREFIX = 'hata:concrnt-signin:proof-attempt:';
const DEAD_PREFIX = 'hata:concrnt-signin:proof-dead:';

function sha256(token: string): string {
	return createHash('sha256').update(token).digest('hex');
}

function validToken(token: unknown): token is string {
	return typeof token === 'string' && token.length > 0 && token.length <= MAX_TOKEN_LENGTH;
}

export class ConcrntProofStore {
	constructor(private redis: Redis.Redis) {}

	private key(kind: ProofKind, hash: string): string {
		return `${PREFIX}${kind}:${hash}`;
	}

	private async isDead(hash: string): Promise<boolean> {
		return await this.redis.get(DEAD_PREFIX + hash) != null;
	}

	/**
	 * 券を出す。token を渡して、すでに有効な券があれば置き換えず、残りの期限を返す。
	 * 失効した token には何も置かない。その場合の expiresAt は今の時刻（先の時刻ではない）
	 */
	public async issue<K extends ProofKind>(kind: K, data: ProofData[K], token?: string): Promise<{ proofToken: string; expiresAt: number }> {
		if (token != null && !validToken(token)) throw new Error('invalid proof token');
		const proofToken = token ?? randomBytes(32).toString('base64url');
		const hash = sha256(proofToken);
		const ttl = PROOF_TTL[kind];
		const key = this.key(kind, hash);

		// 失効した券は、同じ token でも生き返らせない
		if (token != null && await this.isDead(hash)) {
			return { proofToken, expiresAt: Math.floor(Date.now() / 1000) };
		}

		// 返す expiresAt は、本当の期限より後にしない。時刻は命令の前に読み、端数は切り捨てる
		for (let i = 0; i < 3; i++) {
			const beforeSet = Date.now();
			const ok = await hideWriteError(() => this.redis.set(key, JSON.stringify(data), 'EX', ttl, 'NX'));
			if (ok === 'OK') return { proofToken, expiresAt: Math.floor(beforeSet / 1000) + ttl };
			const beforePttl = Date.now();
			const left = await this.redis.pttl(key);
			if (left > 0) return { proofToken, expiresAt: Math.floor((beforePttl + left) / 1000) };
			// 調べる間に消えたときは、置き直す
		}
		throw new Error('failed to issue proof');
	}

	private parse<K extends ProofKind>(raw: string | null): ProofData[K] | null {
		if (raw == null) return null;
		try {
			return JSON.parse(raw) as ProofData[K];
		} catch {
			return null;
		}
	}

	/** 券の中身を見る（消さない） */
	public async read<K extends ProofKind>(kind: K, proofToken: string): Promise<ProofData[K] | null> {
		if (!validToken(proofToken) || !KINDS.includes(kind)) return null;
		const hash = sha256(proofToken);
		const raw = await this.redis.get(this.key(kind, hash));
		if (raw == null || await this.isDead(hash)) return null;
		return this.parse<K>(raw);
	}

	/** 券を使う。一度だけ中身が返る。second-factor は、使ったあと同じ token で issue しても生き返らない */
	public async consume<K extends ProofKind>(kind: K, proofToken: string): Promise<ProofData[K] | null> {
		if (!validToken(proofToken) || !KINDS.includes(kind)) return null;
		const hash = sha256(proofToken);
		if (kind === 'second-factor') return this.parse<K>(await this.takeAndKill(this.key(kind, hash), hash));
		const raw = await this.redis.getdel(this.key(kind, hash));
		if (raw == null || await this.isDead(hash)) return null;
		return this.parse<K>(raw);
	}

	/**
	 * 取り出すのと失効の印を置くのを 1 つの取引にする。間が空くと、そこへ届いた issue が置いた券を、もう一度使えてしまう。
	 * 印を置けた 1 件だけが使える。取引の前に始まった issue があとから券を置いても、印があるので読めない
	 */
	private async takeAndKill(key: string, hash: string): Promise<string | null> {
		// 印はほかの種類の券も止めるので、この種類の券が無いときは置かない
		if (await this.redis.get(key) == null) return null;
		const res = await this.redis.multi().set(DEAD_PREFIX + hash, '1', 'EX', DEAD_TTL, 'NX').getdel(key).exec();
		const [marked, taken] = Array.isArray(res) ? res : [];
		if (marked == null || marked[0] != null || marked[1] !== 'OK') return null;
		if (taken == null || taken[0] != null || typeof taken[1] !== 'string') return null;
		return taken[1];
	}

	private async exists(hash: string): Promise<boolean> {
		const found = await Promise.all(KINDS.map(k => this.redis.get(this.key(k, hash))));
		return found.some(v => v != null);
	}

	/**
	 * 確かめの前に呼ぶ。回数を先に数えるので、同時に来ても 5 回までしか許さない。
	 * 券が無い・使用済み・失効なら、鍵を作らず allowed: false
	 */
	public async attempt(proofToken: string): Promise<{ allowed: boolean }> {
		if (!validToken(proofToken)) return { allowed: false };
		const hash = sha256(proofToken);
		if (await this.isDead(hash) || !await this.exists(hash)) return { allowed: false };

		// 数の作成（期限つき）と加算を 1 つの取引にして、期限のない数を残さない
		const key = ATTEMPT_PREFIX + hash;
		const res = await this.redis.multi().set(key, '0', 'EX', ATTEMPT_TTL, 'NX').incr(key).exec();
		const incr = Array.isArray(res) ? res[1] : null;
		const count = incr != null && incr[0] == null ? Number(incr[1]) : NaN;
		// 見えない結果は許さない
		if (!Number.isInteger(count)) return { allowed: false };
		return { allowed: count <= MAX_ATTEMPTS };
	}

	/** 確かめが外れたときに呼ぶ（数えるのは attempt）。回数を使い切っていたら、券を失効させる */
	public async fail(proofToken: string): Promise<{ expired: boolean }> {
		if (!validToken(proofToken)) return { expired: true };
		const hash = sha256(proofToken);
		if (await this.isDead(hash) || !await this.exists(hash)) return { expired: true };

		const raw = await this.redis.get(ATTEMPT_PREFIX + hash);
		const count = raw == null ? 0 : Number(raw);
		// 読めない数は、使い切ったものとして扱う
		if (Number.isInteger(count) && count < MAX_ATTEMPTS) return { expired: false };

		// 先に印を置いてから券を消す。この間に issue が書いても、印があるので読めない
		await this.redis.set(DEAD_PREFIX + hash, '1', 'EX', DEAD_TTL);
		await this.redis.del(...KINDS.map(k => this.key(k, hash)));
		return { expired: true };
	}
}
