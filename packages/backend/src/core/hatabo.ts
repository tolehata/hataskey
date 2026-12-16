/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 変更を実行するのは各アプリの API。ここで受け付けるのは相談と重複防止用の控えのみ。
export const HATABO_CONSENT = '2026-12-16-hatabo';
export const HATABO_HISTORY_MS = 15 * 24 * 60 * 60 * 1000;
export const HATABO_LOG_MS = 90 * 24 * 60 * 60 * 1000;

// 閲覧記録は暦で1年。2月29日に整理する場合、前年の3月1日分はまだ消さない。
export function hataboReviewCutoff(now: number) {
	const date = new Date(now);
	if (date.getUTCMonth() === 1 && date.getUTCDate() === 29) date.setUTCDate(28);
	date.setUTCFullYear(date.getUTCFullYear() - 1);
	return date;
}

export const HATABO_RESULTS = ['done', 'stopped', 'failed', 'question', 'review'] as const;
export const HATABO_REASONS = ['support', 'abuse', 'incident'] as const;
export type HataboStatus = 'pending' | typeof HATABO_RESULTS[number];
export type HataboReceipt = {
	slot: number;
	kind: string;
	digest: string;
	state: 'claimed' | 'committed' | 'failed';
	target?: string;
	version?: string;
};

export const hataboErrors = {
	forbidden: { id: 'cbdef709-ecdd-4556-888e-24bd57d76a3d', code: 'HATABO_FORBIDDEN', message: 'This role cannot use HATabo.', kind: 'permission' },
	consent: { id: 'fea09011-671b-4bb7-86d0-f6af0d79e2d3', code: 'HATABO_CONSENT_REQUIRED', message: 'Consent is required.' },
	quota: { id: 'fae9bf4b-3e55-43ef-88ce-43dc118feff4', code: 'HATABO_QUOTA', message: 'Consultation limit reached.', httpStatusCode: 429 },
	conflict: { id: 'c94d042b-6147-4633-89ad-baf940ceee42', code: 'HATABO_CONFLICT', message: 'This request is no longer available.' },
} as const;

export function hataboPrompt(message: string): string {
	const normalized = message.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '');
	// 「メッセージ」は左メニューの項目名でもある。本文を含められない配置指定だけを区別する。
	if (/^(?:(?:左(?:サイド)?メニュー|サイドバー|サイドメニュー|左上の機能)のメッセージを|メッセージを(?:左(?:サイド)?メニュー|サイドバー|サイドメニュー|左上の機能)の)(?:非表示|表示|オン|オフ|ピン留め(?:解除)?|固定|先頭|一番[上下]|最後|末尾|\d{1,2}番目)(?:に|にして|して|に移動(?:して)?|に変更(?:して)?)?(?:ください)?[。!]?$/u.test(normalized)) return message.trim();
	if (/ダイレクト(?:メッセージ)?|個人宛|個別(?:の)?(?:チャット|メッセージ)|プライベート(?:メッセージ|チャット)|(?:^|[^a-z])dm(?:$|[^a-z])|directmessage|チャット(?:で|に|を|送)|メッセージ(?:を|送|で|して)/iu.test(normalized)) return '[DM]';
	if (/(?:@[a-z0-9_]+|さん|くん|ちゃん)(?:宛て|宛)?に.{0,80}(?:送信|送って|送る|送れ|送ろう)/iu.test(normalized) && !/ノート|投稿|リノート|ポスト/u.test(normalized)) return '[DM]';
	return message.replaceAll('\0', '').trim();
}

export function isHataboControl(message: string): boolean {
	const value = message.normalize('NFKC').trim().replace(/[!?。、\s]+$/gu, '');
	if (/^(?:一旦|いったん|やっぱり|もう|全部|処理を|応答を|ここで)?(?:やめて|やめる|止めて|とめて|やめ|ストップ|すとっぷ|中断|中止|停止|キャンセル|取り消し|取り消して|stop|cancel)(?:して|ください|ほしい|下さい|くれ|ほしいです|してほしい|してください)?$/iu.test(value)) return true;
	return /^(?:(?:Hatask|Hatady|HataFeed|HATabo)(?:では?|は|の)?)?(?:何ができる(?:の|かな|んですか)?|何ができますか|なにができる|使い方|ヘルプ|help|ストップ|やめて|止めて|違う|ちがう|中止|キャンセル|stop|cancel)$/iu.test(value);
}

// 集計窓は受付時刻からの移動窓。最古の1件が外れる時刻が次回の受付時刻となる。
export function hataboUsage(limit: number, seconds: number, times: readonly Date[], now: number) {
	const windowMs = seconds * 1000;
	const active = times.map(t => t.getTime()).filter(t => t > now - windowMs).sort((a, b) => a - b);
	const remaining = limit === 0 ? null : Math.max(0, limit - active.length);
	const retryAt = remaining === 0 ? new Date(active[active.length - limit] + windowMs).toISOString() : null;
	return { limit, seconds, remaining, retryAt };
}

export function canClaimHataboReceipt(receipts: HataboReceipt[], slot: number, digest: string): boolean {
	return !receipts.some(r => r.slot === slot || (r.digest === digest && r.state !== 'failed'));
}
