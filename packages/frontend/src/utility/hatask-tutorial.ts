/* SPDX-License-Identifier: AGPL-3.0-only */
import type { HataskTutorialKind } from '@/utility/hatask-tutorial-content.js';
import { $i } from '@/i.js';
import { misskeyApi } from '@/utility/misskey-api.js';

// 旗鯖fork(2026-11-28): Hatask の案内の「見た」記録。Hatask の設定（settings）とは別のキーにして、書くのは1キー・1回だけ。
// 旧い印（旧チュートリアルの tutorialDone・HataskTour の newLookTourDone）は、hatask.vue が読み込み済みの設定から渡す。

const SCOPE = ['client', 'hatask'];
const KEY = 'tutorialVersion';
/** 見た人の版。1＝HyTutorial の案内（2026-11-28）。版を上げると、前の版を見た人に新しいところを出す */
const VERSION = 1;
const MISSING = Symbol('missing tutorial key');
type Account = { id: string; token: string };
export type HataskTutorialLegacy = { tutorialDone?: unknown; newLookTourDone?: unknown };

function account(): Account {
	if (!$i) throw new Error('Hatask tutorial requires a signed-in account');
	return { id: $i.id, token: $i.token };
}

function assertAccount(owner: Account): void {
	if (!$i || $i.id !== owner.id || $i.token !== owner.token) throw new Error('Hatask tutorial account changed');
}

async function read(owner: Account): Promise<unknown> {
	assertAccount(owner);
	try {
		const value: unknown = await misskeyApi('i/registry/get', { scope: SCOPE, key: KEY }, owner.token);
		assertAccount(owner);
		return value;
	} catch (error) {
		assertAccount(owner);
		if (error && typeof error === 'object' && 'code' in error && error.code === 'NO_SUCH_KEY') return MISSING;
		throw error;
	}
}

function version(value: unknown): number {
	if (value === MISSING) return 0;
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) throw new TypeError('Unsupported Hatask tutorial version');
	return value;
}

export async function loadHataskTutorialKind(legacy: HataskTutorialLegacy): Promise<HataskTutorialKind | null> {
	const owner = account();
	const seen = version(await read(owner));
	if (seen >= VERSION) return null;
	return seen > 0 || legacy.tutorialDone === true || legacy.newLookTourDone === true ? 'update' : 'initial';
}

export async function completeHataskTutorial(): Promise<void> {
	const owner = account();
	if (version(await read(owner)) >= VERSION) return;
	assertAccount(owner);
	await misskeyApi('i/registry/set', { scope: SCOPE, key: KEY, value: VERSION }, owner.token);
	assertAccount(owner);
}
