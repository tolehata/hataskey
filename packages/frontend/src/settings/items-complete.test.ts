/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { expect, test, vi } from 'vitest';

vi.mock('@@/js/config.js', () => ({ host: 'example.test', version: 'test', lang: 'ja-JP', prefersReducedMotion: false }));
vi.mock('@@/js/intl-const.js', () => ({ hemisphere: 'N' }));
vi.mock('@/os.js', () => ({}));
vi.mock('@/instance.js', () => ({ instance: {} }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/preferences.js', () => ({ prefer: {} }));
vi.mock('@/store.js', () => ({ store: {} }));

const { settingDefs } = await import('./catalog.js');
const { pendingPrefKeys } = await import('./coverage.js');

// 付表（notify・system・link・data）の 175 項目のうち、出す 171 項目。
// 出さない 3 項目（smooth・refresh・expTranslate）と、段階 3 で扱う css は含めない
const listed = [
	'rcv_mention', 'rcv_reply', 'rcv_renote', 'rcv_quote', 'rcv_reaction', 'rcv_poll', 'rcv_follow', 'rcv_followReq',
	'rcv_scheduled', 'rcv_achievement', 'rcv_app', 'readAll', 'resetNotif', 'rcv_chatInvite', 'rcv_schedFail', 'rcv_login',
	'rcv_token', 'rcv_group', 'grouped', 'unreadCount', 'replyParent', 'followBtn', 'toastPos', 'toastAxis',
	'toastTest', 'welcomeBack', 'push', 'pushClear', 'pushTest', 'mailMention', 'mailReply', 'mailQuote',
	'mailFollow', 'mailFollowReq', 'mailGroup', 'soundOn', 'soundVol', 'soundActive', 'snd_notification',
	'snd_reaction', 'snd_chat', 'snd_note', 'snd_noteMy', 'snd_scheduled', 'snd_edited', 'soundReset', 'svol_notification',
	'svol_reaction', 'svol_chat', 'svol_note', 'svol_noteMy', 'svol_scheduled', 'svol_edited', 'rcv_autoRenote', 'htTodo',
	'htShared', 'htMood', 'htMoodTime', 'htUtage', 'rcv_flower', 'rcv_hatady', 'rcv_hatafeed', 'eqNotify',
	'eqMode', 'eqMin', 'msNotify', 'msReplaceToast', 'extToast', 'ccNotify', 'ccToast', 'emojiAdd',
	'hourly', 'loginBonus', 'rcv_quake', 'rcv_chAdd', 'rcv_chDel', 'rcv_bloom', 'rcv_zukan', 'rcv_fest',
	'htTest', 'animation', 'animMfm', 'swipe', 'pull', 'keepOn', 'haptic', 'contextMenu',
	'menuStyle', 'selectable', 'followConfirm', 'followReplies', 'realtime', 'poll', 'dsMedia', 'dsAvatar',
	'dsUrl', 'dsThumb', 'dsCode', 'dsAll', 'hqPlaceholder', 'stickyIcons', 'pageCache', 'lang',
	'region', 'ads', 'animImages', 'extWarn', 'trusted', 'disconnected', 'searchEngine', 'searchUrl',
	'searchQuery', 'appsList', 'tokenNew', 'webhook', 'apiConsole', 'plugins', 'devMode', 'registry',
	'expRender', 'expStack', 'expFolder', 'extOn', 'extHost', 'extHome', 'extLocal', 'extEmoji',
	'extUnlink', 'extNotify', 'ccOn', 'ccProfile', 'ccCheck', 'ccCache', 'ccOpen', 'driveUsage',
	'driveClean', 'uploadFolder', 'keepFilename', 'alwaysSensitive', 'autoSensitive', 'imgQ', 'movQ', 'watermark',
	'watermarkDefault', 'watermarkSync', 'autoBackup', 'profileNow', 'profilesList', 'cloudBackup', 'hataTransfer', 'expNotes',
	'expFav', 'expClip', 'expFollow', 'expList', 'expMute', 'expBlock', 'expAnt', 'impFollow',
	'impList', 'impMute', 'impBlock', 'impAnt', 'impReplies', 'expNoMute', 'expNoIdle', 'clearCache',
	'tips', 'readChats', 'tipsOff'
];

// 付表のあとで決めて足した項目。concrntSignin は account/security に置く
const added = ['dsAll', 'searchQuery', 'extUnlink', 'extNotify', 'ccOpen', 'concrntSignin'];

test('付表の通知・動作・連携・データの項目が、すべて項目の一覧にある', () => {
	expect(listed).toHaveLength(170);
	expect(listed.filter(key => !settingDefs.has(key))).toEqual([]);
});

test('決めて足した項目も、項目の一覧にある', () => {
	expect(added.filter(key => !settingDefs.has(key))).toEqual([]);
});

test('出さない 3 項目は、項目の一覧に無い', () => {
	expect(['smooth', 'refresh', 'expTranslate'].filter(key => settingDefs.has(key))).toEqual([]);
});

test('段階 2 で移す予定の鍵が、pendingPrefKeys に残っていない', () => {
	expect(Object.entries(pendingPrefKeys).filter(([, stage]) => stage === 2)).toEqual([]);
});

// 付表の Hataskeyアプリ（apps）の 36 行と、付表に無いが今の製品にある Hatask のアニメーション（htAnim）
const appsListed = [
	'week', 'hgHome', 'hgPlus', 'hgNav', 'moodReview', 'moodAvg', 'htTz', 'htExport', 'htExportRemind', 'htHelp',
	'hdField', 'hdExport', 'hdHelp', 'hfProject', 'hfExport', 'hfHelp', 'eqPref', 'eqPoll', 'msName', 'msFreq',
	'msBirthday', 'msRandom', 'msUnread', 'msChars', 'msDecoAt', 'msAt', 'msEyeAt', 'msHatask', 'msFace', 'msMin',
	'msMax', 'msDim', 'msDimC', 'msLine', 'msLineC', 'msBack',
];

test('付表の Hataskeyアプリの項目が、すべてそのカテゴリーにある', () => {
	expect(appsListed).toHaveLength(36);
	expect([...appsListed, 'htAnim'].filter(key => !settingDefs.get(key)?.page.startsWith('apps/'))).toEqual([]);
});


test('「？」の説明を持つ項目は、ページにあり、オフとオンの 2 つの側で表せる', async () => {
	const { pageOf } = await import('./catalog.js');
	const withHelp = [...settingDefs.values()].filter(def => def.help != null);
	expect(withHelp.length).toBeGreaterThanOrEqual(14);
	for (const def of withHelp) {
		expect(pageOf(def.page), def.key).toBeDefined();
		// 説明の板は、今の値をオフかオンのどちらかの側に印を付ける（HubHelp.vue）
		expect(def.kind === 'switch' || def.quick != null || (def.options?.length ?? 0) >= 2, def.key).toBe(true);
	}
});
