/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as mfm from 'mfm-js';
import type { Packed } from '@/misc/json-schema.js';
import type { NotificationEmailType } from '@/misc/notification-email-digest.js';
import type { UnreadDigestExcerpt, UnreadDigestItem, UnreadDigestSection } from './hataskey-email-content.js';

/** 1 つの種類につき、メールに載せる行の数 */
const ITEMS_PER_SECTION = 3;

/** MFM の木から平文を集める。装飾は中の字だけを残す */
function plainText(nodes: mfm.MfmNode[]): string {
	let result = '';
	for (const node of nodes) {
		switch (node.type) {
			case 'text': result += node.props.text; break;
			case 'unicodeEmoji': result += node.props.emoji; break;
			case 'emojiCode': result += `:${node.props.name}:`; break;
			case 'mention': result += node.props.acct; break;
			case 'hashtag': result += `#${node.props.hashtag}`; break;
			case 'url': result += node.props.url; break;
			case 'inlineCode': result += node.props.code; break;
			case 'mathInline': result += node.props.formula; break;
			case 'blockCode': result += ` ${node.props.code} `; break;
			case 'mathBlock': result += ` ${node.props.formula} `; break;
			case 'search': result += node.props.query; break;
			default: {
				// link・bold・small・italic・strike・fn・quote・center・plain など、中身の字を残す
				const children = (node as { children?: mfm.MfmNode[] }).children;
				if (children) result += plainText(children);
			}
		}
	}
	return result;
}

/** MFM を平文にして、改行と続く空白を 1 つの空白にし、max 字（コードポイント）で切る */
export function mfmToPlainExcerpt(text: string, max = 80): string {
	const nodes = mfm.parse(text);
	const flat = plainText(nodes).replace(/\s+/g, ' ').trim();
	const chars = Array.from(flat);
	return chars.length > max ? `${chars.slice(0, max).join('')}…` : flat;
}

/** 投稿の冒頭。ダイレクトは伏せ、注釈があれば注釈だけを出す。出す字が無ければ undefined */
export function noteExcerpt(note: Packed<'Note'> | null | undefined): UnreadDigestExcerpt | undefined {
	if (note == null) return undefined;
	if (note.visibility === 'specified') return { kind: 'direct' };
	if (note.cw != null) {
		const text = mfmToPlainExcerpt(note.cw);
		return text === '' ? undefined : { kind: 'cw', text };
	}
	const text = note.text == null ? '' : mfmToPlainExcerpt(note.text);
	return text === '' ? undefined : { kind: 'text', text };
}

/** 雛形（render-hataskey-email の absoluteHttpUrl）と同じ条件を通る URL だけを返す。雛形は通らない URL で投げ、その人のメールが全部失敗するので、ここで落とす */
function safeAvatarUrl(url: string | null | undefined): string | undefined {
	if (!url) return undefined;
	// 制御文字を弾くのが目的なので、雛形と同じ正規表現のまま通す
	// eslint-disable-next-line no-control-regex
	if (/[\s\u0000-\u001f\u007f]/u.test(url) || !/^https?:\/\//i.test(url)) return undefined;
	try {
		const parsed = new URL(url);
		if (!parsed.hostname || parsed.username || parsed.password) return undefined;
		return url;
	} catch {
		return undefined;
	}
}

function excerptOf(notification: Packed<'Notification'>): UnreadDigestExcerpt | undefined {
	switch (notification.type) {
		case 'mention':
		case 'reply':
		case 'quote':
			return noteExcerpt(notification.note);
		case 'groupInvited':
			return { kind: 'group', name: notification.invitation.group.name };
		default:
			return undefined;
	}
}

function toItem(notification: Packed<'Notification'>): UnreadDigestItem {
	// follow・mention など、メールに載せる種類の通知には送り主が必ずある
	const user = (notification as { user: Packed<'UserLite'> }).user;
	return {
		// 詰めた avatarUrl は、リモートの人の分も画像のプロキシ（mediaProxy）を通した URL
		avatarUrl: safeAvatarUrl(user.avatarUrl),
		name: user.name ?? user.username,
		account: user.host == null ? `@${user.username}` : `@${user.username}@${user.host}`,
		createdAt: Date.parse(notification.createdAt),
		excerpt: excerptOf(notification),
	};
}

/** types の順に、件数が 1 以上の種類だけを返す。各種類は新しい順に上から 3 件を items に入れ、count は全件 */
export function toUnreadDigestSections(notifications: Packed<'Notification'>[], types: readonly NotificationEmailType[]): UnreadDigestSection[] {
	const sections: UnreadDigestSection[] = [];
	for (const type of types) {
		const matched = notifications
			.filter(notification => notification.type === type)
			.map(toItem)
			.sort((a, b) => b.createdAt - a.createdAt);
		if (matched.length === 0) continue;
		sections.push({ type, count: matched.length, items: matched.slice(0, ITEMS_PER_SECTION) });
	}
	return sections;
}
