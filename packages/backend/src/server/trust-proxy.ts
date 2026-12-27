/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import ipaddr from 'ipaddr.js';
import type { FastifyServerOptions } from 'fastify';
import type { Config } from '@/config.js';

/** 設定に trustProxy が無いときに信頼する、前段のプロキシの範囲（ループバックと、内部の網だけ） */
const DEFAULT_TRUSTED_PROXIES = ['loopback', 'linklocal', 'uniquelocal'];

/** DEFAULT_TRUSTED_PROXIES と同じ範囲を、ipaddr.js の呼び方で書いたもの */
const DEFAULT_TRUSTED_RANGES: string[] = ['loopback', 'linkLocal', 'private', 'uniqueLocal'];

/**
 * UNIX ソケットのつながりには接続元の IP が無く、上の一覧だけでは request.ip が undefined になる。
 * ソケットにつなげるのは同じ機械の前段だけなので、つないできた相手（0 番目）を信頼し、その先は同じ範囲で見る。
 */
function trustUnixSocketPeer(address: string | undefined, hop: number): boolean {
	if (address == null) return hop === 0;
	return ipaddr.isValid(address) && DEFAULT_TRUSTED_RANGES.includes(ipaddr.process(address).range());
}

/** Fastify に渡す trustProxy を決める。設定にあれば、そのまま使う */
export function resolveTrustProxy(config: Pick<Config, 'trustProxy' | 'socket'>): NonNullable<FastifyServerOptions['trustProxy']> {
	return config.trustProxy ?? (config.socket ? trustUnixSocketPeer as (address: string, hop: number) => boolean : DEFAULT_TRUSTED_PROXIES);
}
