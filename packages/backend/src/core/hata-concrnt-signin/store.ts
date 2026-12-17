/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// コンカレントでのログインの要求と結果の置き場（@concrnt/auth-client の AuthStore）。
// 一度しか使えないことは consume の原子性で決まるので、GETDEL の 1 命令で取り出す。

import type { AuthStore } from '@concrnt/auth-client';
import type * as Redis from 'ioredis';

const PREFIX = 'hata:concrnt-signin:';

// 原因を見分けるために、例外の文に残してよい符号
const REPLY_CODE = /^(OOM|READONLY|LOADING|MISCONF|NOREPLICAS|MASTERDOWN|CLUSTERDOWN|NOAUTH|NOPERM)\b/;
const CONNECTION_CODES = ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EPIPE', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH'];
// つながらないまま再接続の回数を使い切ったときと、待っている間に切れたとき。ioredis は code を付けない
const RETRY_ERROR = 'MaxRetriesPerRequestError';
const CLOSED_MESSAGES = ['Connection is closed.', 'Command aborted due to connection close'];

/** 書き込みの失敗の原因。決まった一覧に当てはまるものだけを返し、元の文はどこも使わない */
function failureLabel(e: unknown): string | null {
	if (!(e instanceof Error)) return null;
	const reply = REPLY_CODE.exec(e.message);
	if (reply != null) return reply[1];
	const { code } = e as { code?: unknown };
	if (typeof code === 'string' && CONNECTION_CODES.includes(code)) return code;
	if (e.name === RETRY_ERROR) return RETRY_ERROR;
	return CLOSED_MESSAGES.includes(e.message) ? 'connection closed' : null;
}

/**
 * 値を書く命令の失敗を、原因の符号だけを持つ例外に置き換える。
 * ioredis は、失敗した命令と引数を例外に付ける。値には ID Token や ccid が入るので、元の例外はログにも呼び出し元にも渡さない
 */
export async function hideWriteError<T>(write: () => Promise<T>): Promise<T> {
	try {
		return await write();
	} catch (e) {
		const label = failureLabel(e);
		throw new Error(label == null ? 'failed to write to Redis' : `failed to write to Redis (${label})`);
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
