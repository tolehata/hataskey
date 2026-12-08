/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// UI V が「名前だけ」で組み立てて使う Tabler の絵の一覧。
// 本物の web は、Tabler の字形を全部ではなく、使う絵だけを抜き出したもので読み込む（packages/icons-subsetter）。
// 抜き出す側は packages/frontend/src/**/*.{ts,vue,js} の中の `ti-名前` という字だけを拾うので、
// 移した logic・scene の表や iconButton('名前')、VMenu の画質の帯のように、名前を `ti-` なしで書いて
// `ti ti-${名前}` と組み立てる絵は、どこにも `ti-名前` と書かれていないと字形が入らず、空白になる。
// 移した .js の中身は変えないので、ここに `ti-名前` の字で並べて、抜き出しに拾わせる。
// 足し忘れは icon-names.test.ts が見張る（使う名前を集め、全部が拾われる絵に入っているかを確かめる）。

export const UI_V_ICONS = [
	'ti-activity', 'ti-alert-circle', 'ti-alert-triangle', 'ti-antenna', 'ti-antenna-bars-2', 'ti-antenna-bars-3',
	'ti-antenna-bars-5', 'ti-aperture', 'ti-app-window', 'ti-apps', 'ti-archive', 'ti-arrow-back-up',
	'ti-arrow-down', 'ti-at', 'ti-award', 'ti-badges', 'ti-bell', 'ti-blur',
	'ti-book', 'ti-book-2', 'ti-books', 'ti-calendar', 'ti-calendar-event', 'ti-calendar-plus',
	'ti-campfire', 'ti-chart-arrows', 'ti-chart-bar', 'ti-chart-dots', 'ti-check', 'ti-checkbox',
	'ti-chef-hat', 'ti-circle', 'ti-circle-off', 'ti-clock', 'ti-cloud', 'ti-cloud-rain',
	'ti-device-tv', 'ti-door-exit', 'ti-droplet', 'ti-elevator', 'ti-exclamation-circle', 'ti-external-link',
	'ti-eye', 'ti-eye-exclamation', 'ti-eye-off', 'ti-feather', 'ti-file', 'ti-flame',
	'ti-flower', 'ti-focus-2', 'ti-grid-3x3', 'ti-grid-4x4', 'ti-grid-dots', 'ti-hash', 'ti-home', 'ti-hourglass',
	'ti-infinity', 'ti-key', 'ti-layout-dashboard', 'ti-layout-grid', 'ti-layout-sidebar', 'ti-leaf',
	'ti-link', 'ti-list', 'ti-lock', 'ti-lock-square', 'ti-login-2', 'ti-mail',
	'ti-medal', 'ti-menu', 'ti-message', 'ti-message-circle', 'ti-message-report', 'ti-messages',
	'ti-mood-edit', 'ti-mood-plus', 'ti-mood-smile', 'ti-notes', 'ti-paw', 'ti-pencil',
	'ti-photo', 'ti-pin', 'ti-planet', 'ti-plant', 'ti-plant-2', 'ti-player-pause',
	'ti-point', 'ti-quote', 'ti-refresh', 'ti-reload', 'ti-repeat', 'ti-resize',
	'ti-ripple', 'ti-search', 'ti-send', 'ti-settings', 'ti-shadow', 'ti-shield-check',
	'ti-snowflake', 'ti-soup', 'ti-sparkles', 'ti-speakerphone', 'ti-star', 'ti-sun',
	'ti-sun-high', 'ti-thumb-up', 'ti-timeline', 'ti-tools-kitchen-2', 'ti-trash', 'ti-universe',
	'ti-user', 'ti-user-plus', 'ti-user-question', 'ti-users-group', 'ti-volume', 'ti-volume-off',
	'ti-wand', 'ti-whirl', 'ti-wind', 'ti-x',
] as const;
