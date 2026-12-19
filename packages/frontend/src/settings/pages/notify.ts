/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { currentUiId } from '../current-ui.js';
import { concrntNotifyStore, concrntToastStore, forgetPushSubscription, loadHataskSettings, mascotNotifyStore, mascotReplaceStore, pushClearStore, pushStore, quakeMinStore, quakeModeStore, quakeNotifyStore, SOUNDS } from '../notify-stores.js';
import type { SettingArt, SettingCategory, SettingPage } from '../catalog.js';
import { $i } from '@/i.js';
import { i18n } from '@/i18n.js';
import { instance } from '@/instance.js';
import * as os from '@/os.js';
import { HATASK_MOOD_REMINDER_TIMES } from '@/utility/hatask-mood-reminder.js';

// 「通知とサウンド」のページの並び。項目の中身は defs/notify.ts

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

/** メールアドレスが無いとき（登録）と、確かめていないとき（確認）の案内。メールが使えないサーバーでは、理由を別に出す */
function emailHint(): string {
	if (instance.enableEmail !== true) return '';
	if ($i?.email == null) return copy._mail.register;
	return $i.emailVerified ? '' : copy._mail.verify;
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
			as: 'note', items: [{ key: 'pushClear', text: i18n.ts.sendPushNotificationReadMessageCaption }],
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

/** Hataskey の通知の設定を読む。読めなかった物があれば 1 回だけ知らせ、次に開いたときにもう一度読む */
export async function loadHata(): Promise<void> {
	const results = await Promise.allSettled([
		loadHataskSettings(),
		quakeNotifyStore.load(), quakeModeStore.load(), quakeMinStore.load(),
		mascotNotifyStore.load(), mascotReplaceStore.load(),
		concrntNotifyStore.load(), concrntToastStore.load(),
	]);
	const failed = results.filter(result => result.status === 'rejected');
	if (failed.length > 0) {
		for (const { reason } of failed) console.error(reason);
		os.toast(copy._load.failed);
	}
}

/** 時刻の札の絵。HATASK_MOOD_REMINDER_TIMES の順（朝・昼・夜・寝る前） */
export const MOOD_ICONS = Object.fromEntries(HATASK_MOOD_REMINDER_TIMES.map((time, i) => [time, ['ti ti-sunrise', 'ti ti-sun', 'ti ti-sunset-2', 'ti ti-moon'][i]]));

const hata: SettingPage = {
	path: 'notify/hata', label: 'Hataskey', app: 'hataskey', icon: 'ti ti-flag', origin: 'hataskey', scene: 'hata',
	// Hatask・地震・マスコット・コンカレントの設定は、サーバーや端末のストレージに聞く
	onShown: loadHata,
	groups: [{
		title: groups.hataWhom,
		rows: [{
			as: 'whom', items: [
				{ key: 'rcv_hatady', icon: 'ti ti-heart-handshake' },
				{ key: 'rcv_chAdd', icon: 'ti ti-user-plus', label: short.chAdd },
				{ key: 'rcv_chDel', icon: 'ti ti-user-minus', label: short.chDel },
			],
		}],
	}, {
		title: groups.hataOthers,
		rows: [{
			as: 'tiles', items: [
				{ key: 'rcv_autoRenote', icon: 'ti ti-repeat' },
				{ key: 'rcv_flower', icon: 'ti ti-flower' },
				{ key: 'rcv_bloom', icon: 'ti ti-plant-2' },
				{ key: 'rcv_zukan', icon: 'ti ti-book' },
				{ key: 'rcv_fest', icon: 'ti ti-confetti' },
				{ key: 'rcv_hatafeed', icon: 'ti ti-rss' },
				{ key: 'rcv_quake', icon: 'ti ti-wave-sine' },
			],
		}],
	}, {
		title: groups.hatask,
		rows: [{
			as: 'links', items: [{ key: 'htAppOff', icon: 'ti ti-bell-off' }],
		}, {
			as: 'tiles', items: [
				{ key: 'htTodo', icon: 'ti ti-checkbox', label: short.htTodo },
				{ key: 'htShared', icon: 'ti ti-calendar-event', label: short.htShared },
				{ key: 'htMood', icon: 'ti ti-mood-smile', label: short.htMood },
			],
		}, {
			as: 'reveal', when: 'htMood', rows: [{
				as: 'chips', key: 'htMoodTime', icon: 'ti ti-clock',
				icons: MOOD_ICONS,
			}],
		}, {
			as: 'tiles', items: [{ key: 'htUtage', icon: 'ti ti-trophy', label: short.htUtage }],
		}, {
			as: 'links', items: [{ key: 'htTest', icon: 'ti ti-bell-ringing', label: short.pushTest }],
		}],
	}, {
		title: groups.quake,
		rows: [{
			as: 'tiles', items: [{ key: 'eqNotify', icon: 'ti ti-wave-sine', label: short.eqNotify }],
		}, {
			as: 'reveal', when: 'eqNotify', rows: [
				{ as: 'pictures', key: 'eqMode' },
				{ as: 'reveal', when: 'eqMode', equals: 'intensity', rows: [{ as: 'select', key: 'eqMin', icon: 'ti ti-chart-bar' }] },
				{ as: 'links', items: [{ key: 'eqPrivacy', icon: 'ti ti-shield-lock' }] },
			],
		}],
	}, {
		title: groups.mascot,
		rows: [{
			as: 'tiles', items: [{ key: 'msNotify', icon: 'ti ti-message-circle' }],
		}, {
			as: 'reveal', when: 'msNotify', rows: [{
				as: 'tiles', items: [{ key: 'msReplaceToast', icon: 'ti ti-bell-off', label: short.msReplaceToast }],
			}],
		}],
	}, {
		title: groups.external,
		rows: [{
			as: 'tiles', items: [
				{ key: 'extToast', icon: 'ti ti-message-2', label: short.extToast },
				{ key: 'ccNotify', icon: 'ti ti-bell' },
			],
		}, {
			as: 'reveal', when: 'ccNotify', rows: [{
				as: 'tiles', items: [{ key: 'ccToast', icon: 'ti ti-message-2' }],
			}],
		}],
	}],
};

export const notifyCategory: SettingCategory = {
	id: 'notify', label: copy.title, icon: 'ti ti-bell', hue: 48,
	pages: [receive, display, push, sound, hata],
};
