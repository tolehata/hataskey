/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import type * as Misskey from 'cherrypick-js';
import { i18n } from '@/i18n.js';
import { prefer } from '@/preferences.js';
import { hideMutedReactionsLocal } from '@/utility/hatasaba-device-prefs.js';

// ヒーローの見本に出すノート。作り物なので、id は本物（英数字だけ）と重ならない形にする。
// 取りに行く物を増やさないように、絵は今ある物だけを使い、本文に URL とカスタム絵文字を入れない

export type SampleNoteId = 'lunch' | 'reply' | 'long' | 'image' | 'renote';

const copy = i18n.ts._hata._settingsHub._sample;
const ID = 'settings-sample-';

const people = {
	taro: { name: copy.taro, username: 'hata', avatarUrl: '/client-assets/tutorial/ai.webp' },
	jiro: { name: copy.jiro, username: 'jiro', avatarUrl: '/static-assets/avatar.png', isCat: true },
	hana: { name: copy.hana, username: 'hana', avatarUrl: '/client-assets/cookie.png' },
};

function picture(name: string, fields: Pick<Misskey.entities.DriveFile, 'md5' | 'size' | 'blurhash' | 'isSensitive'>, side: number): Misskey.entities.DriveFile {
	const url = `/client-assets/tutorial/${name}.webp`;
	return {
		id: `${ID}${name}`, createdAt: new Date().toISOString(), name: copy.picture, type: 'image/webp', ...fields,
		properties: { width: side, height: side }, url, thumbnailUrl: url,
		comment: null, folderId: null, folder: null, userId: null, user: null,
	};
}

function build(id: string, person: keyof typeof people, text: string | null, fields: Partial<Misskey.entities.Note> = {}, minutes = 3): Misskey.entities.Note {
	const userId = `${ID}${person}`;
	return {
		id: `${ID}${id}`, createdAt: new Date(Date.now() - minutes * 60_000).toISOString(), userId,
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
function replyFields(): Partial<Misskey.entities.Note> {
	// ボタンを付けた返信先には、いいねだけのノートでもリアクションの並びが出るので、上の設定がオンの間は返信にしない
	if (hideMutedReactionsLocal.value && prefer.s.showSubNoteFooterButton) return {};
	const reply = build('question', 'jiro', copy.question, {}, 14);
	return { reply, replyId: reply.id };
}

const reacted = { reactions: { '❤': 12, '🎉': 3, '🍛': 1 }, reactionCount: 16, repliesCount: 2, renoteCount: 1 };

/** 見本のノートを作る。日時は、作った時刻の 3 分前 */
export function sampleNote(id: SampleNoteId): Misskey.entities.Note {
	switch (id) {
		case 'lunch': return build(id, 'taro', copy.lunch, reacted);
		case 'reply': return build(id, 'taro', copy.reply, { ...reacted, ...replyFields() });
		case 'long': return build(id, 'hana', copy.long);
		case 'image': {
			const files = [
				picture('ai', { md5: '93552f80eb19b22a61453112eb4f32cc', size: 12238, blurhash: 'eiKw2,IByXxZ~qWXs:-pR*NbR*s:xuRjoL-oR*WCt6WWf6WVf6oeWB', isSensitive: false }, 320),
				picture('natto_failed', { md5: '89c9d4896eed2c88767c0f0173062f69', size: 13196, blurhash: 'LXNA3TD*XAIA%1%M%gt7.TofRioz', isSensitive: true }, 256),
			];
			return build(id, 'taro', copy.lunch, { files, fileIds: files.map(file => file.id) });
		}
		case 'renote': {
			// リアクション済みのノートのリノート（「リアクション済みなど」を選ぶと折りたたまれる）
			const renote = build('sky', 'hana', copy.sky, { reactions: { '❤': 4 }, reactionCount: 4, myReaction: '❤' }, 14);
			return build(id, 'jiro', null, { renote, renoteId: renote.id });
		}
	}
}
