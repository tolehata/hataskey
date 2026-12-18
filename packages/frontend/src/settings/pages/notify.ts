/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { currentUiId } from '../current-ui.js';
import { forgetPushSubscription, pushClearStore, pushStore, SOUNDS } from '../notify-stores.js';
import type { SettingArt, SettingCategory, SettingPage } from '../catalog.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import * as os from '@/os.js';

// 「通知とサウンド」のページの並び。項目の中身は defs/notify.ts。
// Hataskey の通知（notify/hata）のページは、ほかの作業で足す

const copy = i18n.ts._hata._settingsHub._notify;
const groups = copy._groups;
const short = copy._short;

type Rect = Extract<SettingArt, { rects: unknown }>['rects'][number];

const SCREEN: Rect = [1, 1, 70, 44, 'panel', 6];

/** 画面の四隅の 1 つに出るポップアップ */
function positionArt(x: number, y: number): SettingArt {
	return { rects: [SCREEN, [x, y, 28, 9, 'accent', 3]] };
}

const receive: SettingPage = {
	path: 'notify/receive', label: copy._pages.receive, icon: 'ti ti-bell', scene: 'receive',
	groups: [{
		title: groups.whom,
		rows: [{
			as: 'whom', title: groups.noteWhom, items: [
				{ key: 'rcv_mention', icon: 'ti ti-at' },
				{ key: 'rcv_reply', icon: 'ti ti-arrow-back-up' },
				{ key: 'rcv_renote', icon: 'ti ti-repeat' },
				{ key: 'rcv_quote', icon: 'ti ti-quote' },
				{ key: 'rcv_reaction', icon: 'ti ti-mood-happy' },
			],
		}, {
			as: 'whom', title: groups.followWhom, items: [
				{ key: 'rcv_follow', icon: 'ti ti-user-plus' },
				{ key: 'rcv_followReq', icon: 'ti ti-user-question' },
				{ key: 'rcv_chatInvite', icon: 'ti ti-messages', label: short.chatInvite },
				{ key: 'rcv_group', icon: 'ti ti-users-group', label: short.group },
			],
		}],
	}, {
		title: groups.others,
		rows: [{
			as: 'tiles', items: [
				{ key: 'rcv_poll', icon: 'ti ti-chart-bar', label: short.poll },
				{ key: 'rcv_scheduled', icon: 'ti ti-calendar-check', label: short.scheduled },
				{ key: 'rcv_schedFail', icon: 'ti ti-calendar-x', label: short.schedFail },
				{ key: 'rcv_achievement', icon: 'ti ti-trophy', label: short.achievement },
				{ key: 'rcv_app', icon: 'ti ti-apps', label: short.app },
				{ key: 'rcv_login', icon: 'ti ti-login', label: short.login },
				{ key: 'rcv_token', icon: 'ti ti-key', label: short.token },
			],
		}],
	}, {
		rows: [{
			as: 'links', items: [
				{ key: 'readAll', icon: 'ti ti-checks', label: short.readAll },
				{ key: 'resetNotif', icon: 'ti ti-trash', label: short.resetNotif, danger: true },
			],
		}],
	}],
};

const display: SettingPage = {
	path: 'notify/display', label: copy._pages.display, icon: 'ti ti-bell-ringing', scene: 'toast',
	groups: [{
		rows: [{
			as: 'two', rows: [
				{
					as: 'pictures', key: 'toastPos', label: short.toastPos, art: {
						leftTop: positionArt(5, 5),
						rightTop: positionArt(37, 5),
						leftBottom: positionArt(5, 31),
						rightBottom: positionArt(37, 31),
					},
				},
				{
					as: 'pictures', key: 'toastAxis', label: short.toastAxis, art: {
						vertical: { rects: [[16, 5, 40, 10, 'accent', 4], [16, 18, 40, 10, 'accent', 4], [16, 31, 40, 10, undefined, 4]] },
						horizontal: { rects: [[4, 18, 19, 10, 'accent', 4], [26, 18, 19, 10, 'accent', 4], [48, 18, 19, 10, undefined, 4]] },
					},
				},
			],
		}],
	}, {
		rows: [{
			as: 'tiles', items: [
				{ key: 'grouped', icon: 'ti ti-stack-2', label: short.grouped },
				{ key: 'unreadCount', icon: 'ti ti-number-123', label: short.unreadCount },
				{ key: 'replyParent', icon: 'ti ti-arrow-back-up', label: short.replyParent },
				{ key: 'followBtn', icon: 'ti ti-user-plus', label: short.followBtn },
			],
		}],
	}, {
		rows: [{ as: 'tiles', items: [{ key: 'welcomeBack', icon: 'ti ti-hand-stop', label: short.welcomeBack }] }],
	}, {
		title: groups.notices,
		rows: [{
			as: 'tiles', items: [
				{ key: 'emojiAdd', icon: 'ti ti-mood-plus' },
				{ key: 'hourly', icon: 'ti ti-clock' },
				{ key: 'loginBonus', icon: 'ti ti-calendar-star' },
			],
		}],
	}, {
		rows: [{
			as: 'links', items: [{
				key: 'toastTest', icon: 'ti ti-bell-ringing', label: short.toastTest,
				// UI V は、標準の通知のポップアップを出さない
				value: () => currentUiId() === 'v' ? copy._hint.bell : '',
			}],
		}],
	}, {
		// UI V の組。「設定する UI」で UI V を選んだときだけ出る
		ui: 'v',
		rows: [{ as: 'tiles', items: [{ key: 'vFloat', icon: 'ti ti-flame' }] }],
	}],
};

/** 購読の状態を読む。読めなかったら知らせ、次に開いたときにもう一度読む */
async function loadPush(): Promise<void> {
	try {
		await Promise.all([pushStore.load(), pushClearStore.load()]);
	} catch (err) {
		console.error(err);
		forgetPushSubscription();
		os.toast(copy._push.loadFailed);
	}
}

/** メールアドレスが無いか、確かめていないとき、その案内。メールが使えないサーバーでは、理由を別に出す */
function emailHint(): string {
	return instance.enableEmail === true && ($i?.email == null || !$i.emailVerified) ? copy._mail.register : '';
}

const push: SettingPage = {
	path: 'notify/push', label: copy._pages.push, icon: 'ti ti-device-mobile-message', scene: 'push',
	// 購読の状態は、ブラウザとサーバーに聞く
	onShown: loadPush,
	groups: [{
		title: groups.push,
		rows: [{
			as: 'tiles', items: [{ key: 'push', icon: 'ti ti-device-mobile-message', label: short.push }],
		}, {
			as: 'tiles', items: [{ key: 'pushClear', icon: 'ti ti-checks', label: short.pushClear }],
		}, {
			as: 'links', items: [{ key: 'pushTest', icon: 'ti ti-bell-ringing', label: short.pushTest }],
		}],
	}, {
		title: groups.mail,
		rows: [{
			as: 'tiles', items: [
				{ key: 'mailMention', icon: 'ti ti-at' },
				{ key: 'mailReply', icon: 'ti ti-arrow-back-up' },
				{ key: 'mailQuote', icon: 'ti ti-quote' },
				{ key: 'mailFollow', icon: 'ti ti-user-plus' },
				{ key: 'mailFollowReq', icon: 'ti ti-user-question' },
				{ key: 'mailGroup', icon: 'ti ti-users-group' },
				{ key: 'mailNews', icon: 'ti ti-speakerphone', label: short.mailNews },
			],
		}, {
			as: 'links', items: [{ key: 'email', icon: 'ti ti-mail', value: emailHint }],
		}],
	}],
};

const sound: SettingPage = {
	path: 'notify/sound', label: copy._pages.sound, icon: 'ti ti-volume', scene: 'sound',
	groups: [{
		rows: [{
			as: 'tiles', items: [{ key: 'soundOn', icon: 'ti ti-volume', label: short.soundOn }],
		}, {
			as: 'range', key: 'soundVol', label: i18n.ts.volume, low: { icon: 'ti ti-volume-3' }, high: { icon: 'ti ti-volume' },
		}, {
			as: 'tiles', items: [{ key: 'soundActive', icon: 'ti ti-eye', label: short.soundActive }],
		}],
	}, {
		title: groups.sounds,
		rows: [
			...SOUNDS.map(({ snd, svol, icon }) => ({ as: 'sound', key: snd, volume: svol, icon }) as const),
			{ as: 'links', items: [{ key: 'soundReset', icon: 'ti ti-arrow-back-up', label: short.soundReset }] },
		],
	}, {
		// UI V の組。「設定する UI」で UI V を選んだときだけ出る
		ui: 'v',
		rows: [{
			as: 'tiles', items: [{ key: 'vSound', icon: 'ti ti-volume', label: i18n.ts._hata._settingsHub._ui._groups.ambience }],
		}, {
			as: 'reveal', when: 'vSound', rows: [{ as: 'range', key: 'vVol', label: i18n.ts.volume, low: { icon: 'ti ti-volume-3' }, high: { icon: 'ti ti-volume' } }],
		}],
	}],
};

export const notifyCategory: SettingCategory = {
	id: 'notify', label: copy.title, icon: 'ti ti-bell', hue: 48,
	pages: [receive, display, push, sound],
};
