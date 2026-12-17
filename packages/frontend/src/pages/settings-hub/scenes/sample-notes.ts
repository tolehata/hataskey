/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type * as Misskey from 'cherrypick-js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { hatakyuAssetUrl } from '@/utility/hatakyu-asset-table.js';
import type { HatakyuAssetKey } from '@/utility/hatakyu-asset-table.js';
import { hideMutedReactionsLocal } from '@/utility/hatasaba-device-prefs.js';

// ヒーローの見本に出すノート。作り物なので、id は本物（英数字だけ）と重ならない形にする。
// 取りに行く物を増やさないように、絵は今ある物だけを使い、本文に URL とカスタム絵文字を入れない

export type SampleNoteId = 'lunch' | 'reply' | 'long' | 'image' | 'renote';

const copy = i18n.ts._hata._settingsHub._sample;
const ID = 'settings-sample-';
const MINUTE = 60_000;

// アイコンは、小さな丸でも見分けられるハタキュの絵。次郎は、帽子で自分の耳が隠れていて、ネコの耳と重ならない物にする
const people = {
	taro: { name: copy.taro, username: 'hata', avatarUrl: hatakyuAssetUrl('waving') },
	jiro: { name: copy.jiro, username: 'jiro', avatarUrl: hatakyuAssetUrl('vacation'), isCat: true },
	hana: { name: copy.hana, username: 'hana', avatarUrl: hatakyuAssetUrl('handingInviteCode') },
};

/** ハタキュ表示をオフにしている人にも、見本では出す。大きさは本当の値を入れる（1 枚のときの形は、縦横の比で変わる） */
function picture(key: HatakyuAssetKey, [width, height]: [number, number], fields: Pick<Misskey.entities.DriveFile, 'name' | 'md5' | 'size' | 'blurhash' | 'isSensitive'>, createdAt: number): Misskey.entities.DriveFile {
	const url = hatakyuAssetUrl(key);
	return {
		id: `${ID}${key}`, createdAt: new Date(createdAt).toISOString(), type: 'image/png', ...fields,
		properties: { width, height }, url, thumbnailUrl: url,
		comment: null, folderId: null, folder: null, userId: null, user: null,
	};
}

function build(id: string, createdAt: number, person: keyof typeof people, text: string | null, fields: Partial<Misskey.entities.Note> = {}): Misskey.entities.Note {
	const userId = `${ID}${person}`;
	return {
		id: `${ID}${id}`, createdAt: new Date(createdAt).toISOString(), userId,
		user: {
			id: userId, host: null, avatarBlurhash: null, avatarDecorations: [], noteCharm: null,
			isBot: false, isCat: false, isLocked: false, emojis: {}, onlineStatus: 'unknown', badgeRoles: [], ...people[person],
		},
		text, cw: null, visibility: 'public', localOnly: false,
		// ミュートした人のリアクションを隠す設定がオンだと、リアクションの並びは、見本でも、だれのリアクションかを取りに行く。
		// いいねだけを受け付けるノートには並びが無いので、そちらにする
		reactionAcceptance: hideMutedReactionsLocal.value ? 'likeOnly' : null,
		renoteCount: 0, repliesCount: 0, reactionCount: 0, reactions: {}, reactionEmojis: {},
		fileIds: [], files: [], replyId: null, renoteId: null, hasDeliveryTargets: false, ...fields,
	};
}

/** 返信先。見えているノートの更新を受け取りに行かないように、5 分より前にする（use-note-capture.ts） */
function replyFields(now: number): Partial<Misskey.entities.Note> {
	// ボタンを付けた返信先には、いいねだけのノートでもリアクションの並びが出るので、上の設定がオンの間は返信にしない
	if (hideMutedReactionsLocal.value && prefer.s.showSubNoteFooterButton) return {};
	const reply = build('question', now - 14 * MINUTE, 'jiro', copy.question);
	return { reply, replyId: reply.id };
}

const reacted = { reactions: { '❤': 12, '🎉': 3, '🍛': 1 }, reactionCount: 16, repliesCount: 2, renoteCount: 1 };

/** 見本のノートを作る。日時は、now の 3 分前 */
export function sampleNote(id: SampleNoteId, now: number): Misskey.entities.Note {
	const at = now - 3 * MINUTE;
	switch (id) {
		case 'lunch': return build(id, at, 'taro', copy.lunch, reacted);
		case 'reply': return build(id, at, 'taro', copy.reply, { ...reacted, ...replyFields(now) });
		case 'long': return build(id, at, 'hana', copy.long);
		case 'image': {
			const files = [
				picture('chefCookingTall', [500, 750], { name: copy.cooking, md5: '6e03545e919233a12dfd636c76b87827', size: 38179, blurhash: 'eMS69^^#s*bx%G-ns,R.j[ay~2IvWZ${ItS7NLxVayofIXxoaeNLt5', isSensitive: false }, at),
				picture('pcExploding', [500, 500], { name: copy.explosion, md5: 'c5267e511114056d024a0e4364911add', size: 39613, blurhash: 'eKE3Vt$ae6jE8^MxePS*Ods,00OIo~aI-:%KT4$c=oR;~0niR:XTRp', isSensitive: true }, at),
			];
			return build(id, at, 'taro', copy.lunch, { files, fileIds: files.map(file => file.id) });
		}
		case 'renote': {
			// リアクション済みのノートのリノート（「リアクション済みなど」を選ぶと折りたたまれる）
			const renote = build('sky', now - 14 * MINUTE, 'hana', copy.sky, { reactions: { '❤': 4 }, reactionCount: 4, myReaction: '❤' });
			return build(id, at, 'jiro', null, { renote, renoteId: renote.id });
		}
	}
}
