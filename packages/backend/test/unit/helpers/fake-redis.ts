/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// Redis の代わりになる、メモリの上の偽物。試し専用で、使う命令だけを持つ。
// 期限は Date.now() で見るので、vi.useFakeTimers() で進められる。

type Entry = { value: string; expireAt: number | null };
type Command = [name: string, args: unknown[]];

export class FakeRedis {
	private store = new Map<string, Entry>();

	private live(key: string): Entry | undefined {
		const e = this.store.get(key);
		if (e == null) return undefined;
		if (e.expireAt != null && e.expireAt <= Date.now()) {
			this.store.delete(key);
			return undefined;
		}
		return e;
	}

	/** 生きている鍵と値の全部（試しが中身を調べるため） */
	dump(): Record<string, string> {
		const out: Record<string, string> = {};
		for (const key of [...this.store.keys()]) {
			const e = this.live(key);
			if (e != null) out[key] = e.value;
		}
		return out;
	}

	/** 鍵の残り期限（ミリ秒）。無ければ undefined、期限なしなら null */
	expiresInMs(key: string): number | null | undefined {
		const e = this.live(key);
		if (e == null) return undefined;
		return e.expireAt == null ? null : e.expireAt - Date.now();
	}

	async set(key: string, value: string, ...opts: (string | number)[]): Promise<'OK' | null> {
		let ex: number | null = null;
		let nx = false;
		let xx = false;
		for (let i = 0; i < opts.length; i++) {
			const o = String(opts[i]).toUpperCase();
			if (o === 'EX' || o === 'PX') {
				const n = Number(opts[++i]);
				// 本物の Redis と同じく、端数は断る
				if (!Number.isInteger(n)) throw new Error('ERR value is not an integer or out of range');
				ex = o === 'EX' ? n * 1000 : n;
			} else if (o === 'NX') nx = true;
			else if (o === 'XX') xx = true;
			else throw new Error(`FakeRedis: unsupported SET option ${o}`);
		}
		if (ex != null && !(ex > 0)) throw new Error('ERR invalid expire time in set');
		const exists = this.live(key) != null;
		if ((nx && exists) || (xx && !exists)) return null;
		this.store.set(key, { value: String(value), expireAt: ex == null ? null : Date.now() + ex });
		return 'OK';
	}

	async get(key: string): Promise<string | null> {
		return this.live(key)?.value ?? null;
	}

	async mget(...keys: string[]): Promise<(string | null)[]> {
		return keys.map(k => this.live(k)?.value ?? null);
	}

	async getdel(key: string): Promise<string | null> {
		const e = this.live(key);
		if (e == null) return null;
		this.store.delete(key);
		return e.value;
	}

	async del(...keys: string[]): Promise<number> {
		let n = 0;
		for (const k of keys) {
			if (this.live(k) != null) {
				this.store.delete(k);
				n++;
			}
		}
		return n;
	}

	/** 期限は変えない。無ければ 1 を期限なしで作る */
	async incr(key: string): Promise<number> {
		const e = this.live(key);
		const n = e == null ? 0 : Number(e.value);
		if (!Number.isInteger(n)) throw new Error('ERR value is not an integer or out of range');
		this.store.set(key, { value: String(n + 1), expireAt: e?.expireAt ?? null });
		return n + 1;
	}

	async expire(key: string, seconds: number): Promise<0 | 1> {
		const e = this.live(key);
		if (e == null) return 0;
		e.expireAt = Date.now() + seconds * 1000;
		return 1;
	}

	/** 秒。鍵が無ければ -2、期限なしなら -1 */
	async ttl(key: string): Promise<number> {
		const e = this.live(key);
		if (e == null) return -2;
		if (e.expireAt == null) return -1;
		return Math.round((e.expireAt - Date.now()) / 1000);
	}

	/** ミリ秒。鍵が無ければ -2、期限なしなら -1 */
	async pttl(key: string): Promise<number> {
		const e = this.live(key);
		if (e == null) return -2;
		if (e.expireAt == null) return -1;
		return e.expireAt - Date.now();
	}

	/** MULTI/EXEC の代わり。順に流し、ioredis と同じ [[err, 結果], …] を返す */
	multi() {
		const queue: Command[] = [];
		const chain = {
			set: (...args: unknown[]) => (queue.push(['set', args]), chain),
			get: (...args: unknown[]) => (queue.push(['get', args]), chain),
			getdel: (...args: unknown[]) => (queue.push(['getdel', args]), chain),
			incr: (...args: unknown[]) => (queue.push(['incr', args]), chain),
			expire: (...args: unknown[]) => (queue.push(['expire', args]), chain),
			del: (...args: unknown[]) => (queue.push(['del', args]), chain),
			exec: async (): Promise<[Error | null, unknown][]> => {
				const results: [Error | null, unknown][] = [];
				for (const [name, args] of queue) {
					try {
						const fn = (this as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[name];
						results.push([null, await fn.apply(this, args)]);
					} catch (e) {
						results.push([e as Error, null]);
					}
				}
				return results;
			},
		};
		return chain;
	}
}
