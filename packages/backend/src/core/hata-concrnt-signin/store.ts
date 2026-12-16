/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// コンカレントでのログインの要求と結果の置き場（@concrnt/auth-client の AuthStore）。
// 一度しか使えないことは consume の原子性で決まるので、GETDEL の 1 命令で取り出す。

import type { AuthStore } from '@concrnt/auth-client';
import type * as Redis from 'ioredis';

const PREFIX = 'hata:concrnt-signin:';

/**
 * 値を書く命令の失敗を、中身の無い例外に置き換える。
 * ioredis は、失敗した命令と引数を例外に付ける。値には ID Token や ccid が入るので、元の例外はログにも呼び出し元にも渡さない
 */
export async function hideWriteError<T>(write: () => Promise<T>): Promise<T> {
	try {
		return await write();
	} catch {
		throw new Error('failed to write to Redis');
	}
}

export class RedisAuthStore implements AuthStore {
	constructor(private redis: Redis.Redis) {}

	/** expiresAt は UNIX 秒 */
	public async put(key: string, value: string, expiresAt: number): Promise<void> {
		// EX は 1 以上の整数でなければならない。端数は切り捨て、もう過ぎた期限でも 1 秒で消す
		const ttl = Math.max(1, Math.floor(expiresAt) - Math.floor(Date.now() / 1000));
		await hideWriteError(() => this.redis.set(PREFIX + key, value, 'EX', ttl));
	}

	public async get(key: string): Promise<string | null> {
		return await this.redis.get(PREFIX + key);
	}

	/** 取り出して消す。同時に呼んでも、値を得るのは 1 つだけ */
	public async consume(key: string): Promise<string | null> {
		return await this.redis.getdel(PREFIX + key);
	}
}
