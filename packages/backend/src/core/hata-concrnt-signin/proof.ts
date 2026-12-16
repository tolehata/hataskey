/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// コンカレントでのログインの引換券。要求の結果は一度しか受け取れないので、
// 続きの操作が要るときは、Redis に短い間だけ置いたこの券をブラウザに渡す。

import { createHash, randomBytes } from 'node:crypto';
import type * as Redis from 'ioredis';

export type ConcrntIdentity = { ccid: string; name: string | null; domain: string | null };

export type ProofData = {
	'second-factor': { userId: string; ccid: string };
	'identity': ConcrntIdentity;
	'elsewhere': { userId: string; ccid: string };
	'move': ConcrntIdentity & { userId: string };
};

export type ProofKind = keyof ProofData;

/** 種類ごとの期限（秒） */
export const PROOF_TTL: Record<ProofKind, number> = {
	'second-factor': 300,
	'identity': 3600,
	'elsewhere': 300,
	'move': 300,
};

const KINDS = Object.keys(PROOF_TTL) as ProofKind[];
const MAX_FAILURES = 5;
// 失敗の数は、どの種類の券より長く持つ（途中で消えて数が戻らないように）
const FAIL_TTL = Math.max(...Object.values(PROOF_TTL));
const MAX_TOKEN_LENGTH = 256;
const PREFIX = 'hata:concrnt-signin:proof:';
const FAIL_PREFIX = 'hata:concrnt-signin:proof-fail:';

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
		const n = Number(await this.redis.get(FAIL_PREFIX + hash));
		return n >= MAX_FAILURES;
	}

	/** 券を出す。token を渡して、すでに有効な券があれば置き換えず、残りの期限を返す */
	public async issue<K extends ProofKind>(kind: K, data: ProofData[K], token?: string): Promise<{ proofToken: string; expiresAt: number }> {
		const proofToken = token ?? randomBytes(32).toString('base64url');
		const hash = sha256(proofToken);
		const ttl = PROOF_TTL[kind];
		const key = this.key(kind, hash);

		// 失効した券は、同じ token でも生き返らせない
		if (token != null && await this.isDead(hash)) {
			return { proofToken, expiresAt: Math.floor(Date.now() / 1000) + ttl };
		}

		for (let i = 0; i < 3; i++) {
			const ok = await this.redis.set(key, JSON.stringify(data), 'EX', ttl, 'NX');
			if (ok === 'OK') return { proofToken, expiresAt: Math.floor(Date.now() / 1000) + ttl };
			const left = await this.redis.ttl(key);
			if (left > 0) return { proofToken, expiresAt: Math.floor(Date.now() / 1000) + left };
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

	/** 券を使う。一度だけ中身が返る */
	public async consume<K extends ProofKind>(kind: K, proofToken: string): Promise<ProofData[K] | null> {
		if (!validToken(proofToken) || !KINDS.includes(kind)) return null;
		const hash = sha256(proofToken);
		const raw = await this.redis.getdel(this.key(kind, hash));
		if (raw == null || await this.isDead(hash)) return null;
		return this.parse<K>(raw);
	}

	/** 二要素認証の失敗を数える。5 回目で券を消す */
	public async fail(proofToken: string): Promise<{ expired: boolean }> {
		if (!validToken(proofToken)) return { expired: true };
		const hash = sha256(proofToken);
		if (await this.isDead(hash)) return { expired: true };

		// 出していない券の数を増やさない
		const found = await Promise.all(KINDS.map(k => this.redis.get(this.key(k, hash))));
		if (found.every(v => v == null)) return { expired: true };

		// 数の作成（期限つき）と加算を 1 つの取引にして、期限のない数を残さない
		const res = await this.redis.multi()
			.set(FAIL_PREFIX + hash, '0', 'EX', FAIL_TTL, 'NX')
			.incr(FAIL_PREFIX + hash)
			.exec();
		const count = Number(res?.[1]?.[1]);
		if (count >= MAX_FAILURES) {
			await this.redis.del(...KINDS.map(k => this.key(k, hash)));
			return { expired: true };
		}
		return { expired: false };
	}
}
