/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 *
 * 旗鯖fork: 絵文字申請の「保留」が壊れていないことを、実ソースを読んで確かめる。
 *
 * ⚠️このテストの主目的は「保留にした申請が二度と処理できなくなる」事故の再発防止。
 *   承認・却下・再確認のいずれかが status を pending だけで判定するように戻ると、
 *   保留中の申請が詰まって管理者が手を出せなくなる。実装当初その状態だった。
 * ⚠️保留は「入力値を保存したうえで後回しにする」機能なので、
 *   保留APIが承認APIと同じ項目を受け取っていることも検査する。
 *   片方だけ項目が増えると「承認では直せるが保留では消える」ことになる。
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from 'vitest';

function readRepoFile(relativePath: string): string {
	// ⚠️import.meta.url は Vite にアセット参照として書き換えられるため使わない。
	//   vitest は packages/frontend で動くので、リポジトリ根はそこから2つ上。
	return fs.readFileSync(path.join(process.cwd(), '../..', relativePath), 'utf8');
}

describe('絵文字申請の保留', () => {
	const service = readRepoFile('packages/backend/src/core/FeedbackService.ts');
	const holdEndpoint = readRepoFile('packages/backend/src/server/api/endpoints/hata/feedback/emoji-requests/hold.ts');
	const approveEndpoint = readRepoFile('packages/backend/src/server/api/endpoints/hata/feedback/emoji-requests/approve.ts');
	const listEndpoint = readRepoFile('packages/backend/src/server/api/endpoints/hata/feedback/emoji-requests.ts');
	const endpointList = readRepoFile('packages/backend/src/server/api/endpoint-list.ts');
	// 旗鯖fork(2026-11-25): 旧い審査・申請の画面は撤去した。今の審査は use-hatafeed-emoji-review.ts、申請は use-hatafeed-emoji-request.ts
	const review = readRepoFile('packages/frontend/src/utility/use-hatafeed-emoji-review.ts');
	const reviewLook = readRepoFile('packages/frontend/src/utility/hatafeed-emoji-review.ts');
	const reviewAdd = readRepoFile('packages/frontend/src/components/hatafeed/HataFeedEmojiReviewAdd.vue');
	const reviewMobile = readRepoFile('packages/frontend/src/components/hatafeed/HataFeedEmojiReviewMobile.vue');
	const requestForm = readRepoFile('packages/frontend/src/utility/use-hatafeed-emoji-request.ts');
	const requestDialog = readRepoFile('packages/frontend/src/components/hatafeed/HataFeedEmojiRequestDialog.vue');
	const feedEntity = readRepoFile('packages/backend/src/core/entities/FeedbackEntityService.ts');

	test('保留中の申請を承認・却下できる（詰まらせない）', () => {
		// ⚠️ここが pending だけに戻ると、保留した申請が二度と処理できなくなる。
		expect(service).toContain("if (req.status !== 'pending' && req.status !== 'held') return;");
		// 承認・却下の両方に入っていること（片方だけだと却下できない等の片翼落ちになる）
		const guards = service.match(/if \(req\.status !== 'pending' && req\.status !== 'held'\) return;/g) ?? [];
		expect(guards.length).toBeGreaterThanOrEqual(2);
		// 古い形の判定が残っていないこと
		expect(service).not.toContain("if (req.status !== 'pending') return;");
	});

	test('承認画面の再確認も保留中を通す', () => {
		// ⚠️ここが pending だけだと「もう処理済みです」と誤判定して操作を弾く。
		expect(review).toContain("if (latest[0]?.status === 'pending' || latest[0]?.status === 'held') return true;");
	});

	test('保留は入力値を保存する（承認と同じ項目を受け取る）', () => {
		for (const field of ['name', 'category', 'aliases', 'license', 'localOnly', 'isSensitive']) {
			expect(holdEndpoint).toContain(`${field}:`);
			expect(approveEndpoint).toContain(`${field}:`);
		}
		// 保留処理そのものが入力値を書き戻していること
		expect(service).toContain('public async holdEmojiRequest');
		expect(service).toContain("status: 'held',");
	});

	test('保留して次へ、が保存せず送るだけの実装に戻っていない', () => {
		// ⚠️当初は次の申請へ送るだけで何も保存していなかった。その形に戻さない。
		expect(review).toContain("misskeyApi('hata/feedback/emoji-requests/hold', { requestId: request.id, comment: reason || null, name: value.name.trim() || undefined, ...registration })");
		for (const field of ['category', 'aliases', 'license', 'localOnly', 'isSensitive']) expect(review.slice(review.indexOf('const registration = {'))).toMatch(new RegExp(`^\\s+${field}: value\\.`, 'mu'));
	});

	test('保留がスタッフ専用で、一覧の絞り込みと通知に載っている', () => {
		expect(holdEndpoint).toContain('requireModerator: true');
		expect(holdEndpoint).toContain('secure: true');
		expect(endpointList).toContain("'hata/feedback/emoji-requests/hold'");
		expect(listEndpoint).toContain("'held'");
		expect(service).toContain("'emojiHeld'");
	});

	test('保留中は未解決として扱う（解決済みの数え方に混ぜない）', () => {
		// 保留専用の列を増やさない代わりに resolved* を流用しているので、
		// その意図がコメントとして残っていること（読んだ人が「解決済み」と誤解しないため）。
		expect(service).toContain('status が held の間は「未解決」であり');
	});
	test('保留中がHataFeedの表示・絞り込み・色分けに揃っている', () => {
		const feed = readRepoFile('packages/frontend/src/utility/hatafeed.ts');
		// ⚠️型・ラベル・アイコン・絞り込み・色のどれかが欠けると
		//   「一覧には出るが絞り込めない」「未処理と見分けられない」になる。
		expect(feed).toContain("'pending' | 'held' | 'approved' | 'rejected'");
		expect(feed).toContain('held: copy.emojiHeld,');
		// 名前は言語ファイル（_hata._hatafeed._emojiReviewData.held）から出す
		expect(reviewLook).toContain("{ id: 'held', get label() { return reviewDataCopy().held; }, icon: 'pause' },");
		expect(reviewLook).toContain("held: { get label() { return reviewDataCopy().held; }, icon: 'pause' },");
		expect(readRepoFile('packages/frontend/src/components/hatafeed/HataFeedEmojiReviewPill.vue')).toMatch(/\[data-[a-z]+='held'\]/u);
	});

	test('連続確認のキューに保留中も並ぶ', () => {
		// ⚠️ここを pending だけにすると、保留した申請が誰の目にも触れなくなる。
		expect(review).toContain("(['pending', 'held'] as const).map(async status =>");
		expect(reviewLook).toMatch(/export function isOpenReview\([^)]*\)[^{]*\{ return status === 'pending' \|\| status === 'held'; \}/u);
	});

	test('保留したあとは、ほかの申請へ進む（同じ申請を開いたままにしない）。承認・保留・リジェクトを数える', () => {
		const body = review.slice(review.indexOf('async function resolve('), review.indexOf('// ---- 更新・取り下げ'));
		expect(body).toContain('const rest = open.value.filter(item => item.id !== request.id);');
		expect(body).toContain('selectedId.value = (rest[at] ?? rest[0] ?? open.value[0])?.id ?? null;');
		expect(body).toContain('tally.value = { ...tally.value, [result]: tally.value[result] + 1 };');
	});

	test('管理一覧でリジェクト・保留理由を表示し、保留中を再確認できる', () => {
		expect(feedEntity).toContain('resolvedComment: src.resolvedComment');
		for (const source of [reviewAdd, reviewMobile]) expect(source).toContain('v-if="current.resolvedComment"');
		expect(review).toContain('const inQueue = computed(() => current.value != null && isOpenReview(current.value.status));');
	});

	test('申請後に札を閉じず次の絵文字へ進める', () => {
		expect(requestDialog).toContain('@click="state.restart()"');
		expect(requestForm).toMatch(/\n\t(?:async )?function restart\(\)/u);
		expect(requestForm).toContain("misskeyApi('hata/feedback/emoji-quota'");
	});
});
