/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { defineAsyncComponent } from 'vue';
import type { AsyncComponentLoader } from 'vue';
import type { RouteDef } from '@/lib/nirax.js';
import { $i, iAmAdmin, iAmModerator } from '@/i.js';
import { activeUi } from '@/utility/active-ui.js';
import { registerPageLoader, registerPageRoutes } from '@/utility/page-preload.js';
import MkLoading from '@/pages/_loading_.vue';
import MkError from '@/pages/_error_.vue';
import PageTimeline from '@/pages/timeline.vue';

export const page = (loader: AsyncComponentLoader) => {
	// 旗鯖fork: 先読み（utility/page-preload.ts）と表示で同じ読み込みを使う。失敗したら捨て、開いたときに読み直す
	let loading: ReturnType<AsyncComponentLoader> | null = null;
	const load: AsyncComponentLoader = () => {
		loading ??= loader().catch((error: unknown) => {
			loading = null;
			throw error;
		});
		return loading;
	};
	const component = defineAsyncComponent({
		loader: load,
		loadingComponent: MkLoading,
		errorComponent: MkError,
	});
	registerPageLoader(component, load);
	return component;
};

function chatPage(...args: Parameters<typeof page>) {
	return $i?.policies.chatAvailability !== 'unavailable' ? page(...args) : page(() => import('@/pages/not-found.vue'));
}

const routes = [{
	name: 'index',
	path: '/',
	component: $i ? PageTimeline : page(() => import('@/pages/welcome.vue')),
}, {
	path: '/timeline',
	component: PageTimeline,
}, {
	path: '/@:username/pages/:pageName(*)',
	component: page(() => import('@/pages/page.vue')),
}, {
	path: '/@:acct/following',
	component: page(() => import('@/pages/user/following.vue')),
}, {
	path: '/@:acct/followers',
	component: page(() => import('@/pages/user/followers.vue')),
}, {
	name: 'user',
	path: '/@:acct/:page?',
	component: page(() => import('@/pages/user/index.vue')),
}, {
	name: 'note',
	path: '/notes/:noteId/:initialTab?',
	component: page(() => import('@/pages/note.vue')),
}, {
	name: 'list',
	path: '/list/:listId',
	component: page(() => import('@/pages/list.vue')),
}, {
	path: '/clips/:clipId',
	component: page(() => import('@/pages/clip.vue')),
}, {
	path: '/chat',
	name: 'chat',
	component: chatPage(() => import('@/pages/chat/home.vue')),
	loginRequired: true,
}, {
	path: '/chat/user/:userId',
	name: 'chat-room',
	component: chatPage(() => import('@/pages/chat/room.vue')),
	loginRequired: true,
}, {
	path: '/chat/room/:roomId',
	name: 'chat-room',
	component: chatPage(() => import('@/pages/chat/room.vue')),
	loginRequired: true,
}, {
	path: '/chat/messages/:messageId',
	component: chatPage(() => import('@/pages/chat/message.vue')),
	loginRequired: true,
}, {
	path: '/instance-info/:host',
	component: page(() => import('@/pages/instance-info.vue')),
}, {
	name: 'settings',
	path: '/settings',
	component: page(() => import('@/pages/settings-redesign/gateway.vue')),
	loginRequired: true,
	children: [{
		path: '/profile',
		name: 'profile',
		component: page(() => import('@/pages/settings/profile.vue')),
	}, {
		path: '/note-charm',
		name: 'note-charm',
		component: page(() => import('@/pages/settings/note-charm.vue')),
	}, {
		path: '/avatar-decoration',
		name: 'avatarDecoration',
		component: page(() => import('@/pages/settings/avatar-decoration.vue')),
	}, {
		path: '/privacy',
		name: 'privacy',
		component: page(() => import('@/pages/settings/privacy.vue')),
	}, {
		path: '/emoji-palette',
		name: 'emoji-palette',
		component: page(() => import('@/pages/settings/emoji-palette.vue')),
	}, {
		path: '/drive',
		name: 'drive',
		component: page(() => import('@/pages/settings/drive.vue')),
	}, {
		path: '/drive/cleaner',
		name: 'drive',
		component: page(() => import('@/pages/settings/drive-cleaner.vue')),
	}, {
		path: '/notifications',
		name: 'notifications',
		component: page(() => import('@/pages/settings/notifications.vue')),
	}, {
		path: '/email',
		name: 'email',
		component: page(() => import('@/pages/settings/email.vue')),
	}, {
		path: '/security',
		name: 'security',
		component: page(() => import('@/pages/settings/security.vue')),
	}, {
		path: '/preferences',
		name: 'preferences',
		component: page(() => import('@/pages/settings/preferences.vue')),
	}, {
		path: '/theme/install',
		name: 'theme',
		component: page(() => import('@/pages/settings/theme.install.vue')),
	}, {
		path: '/theme/manage',
		name: 'theme',
		component: page(() => import('@/pages/settings/theme.manage.vue')),
	}, {
		path: '/theme',
		name: 'theme',
		component: page(() => import('@/pages/settings/theme.vue')),
	}, {
		path: '/navbar',
		name: 'navbar',
		component: page(() => import('@/pages/settings/navbar.vue')),
	}, {
		path: '/timeline',
		name: 'timeline',
		component: page(() => import('@/pages/settings/timeline.vue')),
	}, {
		path: '/statusbar',
		name: 'statusbar',
		component: page(() => import('@/pages/settings/statusbar.vue')),
	}, {
		path: '/sounds',
		name: 'sounds',
		component: page(() => import('@/pages/settings/sounds.vue')),
	}, {
		path: '/plugin/install',
		name: 'plugin',
		component: page(() => import('@/pages/settings/plugin.install.vue')),
	}, {
		path: '/plugin',
		name: 'plugin',
		component: page(() => import('@/pages/settings/plugin.vue')),
	}, {
		path: '/account-data',
		name: 'account-data',
		component: page(() => import('@/pages/settings/account-data.vue')),
	}, {
		path: '/mute-block',
		name: 'mute-block',
		component: page(() => import('@/pages/settings/mute-block.vue')),
	}, {
		path: '/connect',
		name: 'connect',
		component: page(() => import('@/pages/settings/connect.vue')),
	}, {
		path: '/apps',
		name: 'connect',
		component: page(() => import('@/pages/settings/apps.vue')),
	}, {
		path: '/webhook/edit/:webhookId',
		name: 'connect',
		component: page(() => import('@/pages/settings/webhook.edit.vue')),
	}, {
		path: '/webhook/new',
		name: 'connect',
		component: page(() => import('@/pages/settings/webhook.new.vue')),
	}, {
		path: '/deck',
		name: 'deck',
		component: page(() => import('@/pages/settings/deck.vue')),
	}, {
		path: '/custom-css',
		name: 'preferences',
		component: page(() => import('@/pages/settings/custom-css.vue')),
	}, {
		path: '/profiles',
		name: 'profiles',
		component: page(() => import('@/pages/settings/profiles.vue')),
	}, {
		path: '/accounts',
		name: 'profile',
		component: page(() => import('@/pages/settings/accounts.vue')),
	}, {
		path: '/other',
		name: 'other',
		component: page(() => import('@/pages/settings/other.vue')),
        }, {
                path: '/hata-custom',
                name: 'hata-custom',
                component: page(() => import('@/pages/settings/hata-custom.vue')),
	}, {
		path: '/hataskey-ui-c',
		name: 'hataskey-ui-c-settings',
		component: page(() => import('@/pages/settings-redesign/HataskeyUiCSettings.vue')),
	}, {
		path: '/hatafeed',
		name: 'hatafeed-settings',
		component: page(() => import('@/pages/settings-redesign/HataFeedSettingsSurface.vue')),
	}, {
		path: '/external-account',
		name: 'external-account',
		component: page(() => import('@/pages/settings/external-account.vue')),
		// 旗鯖fork: 開くタブと、見せる連携先のカードを URL で指定できるようにする。
		query: {
			tab: 'tab',
			service: 'service',
		},
	}, {
		// 旗鯖fork: コンカレント連携の設定は外部アカウント連携のページにまとめた。古いリンクとブックマークをそのカードへ移す。
		// 文字列で書くと元の query が「?」でつながって壊れるので、関数で書く。
		path: '/concrnt',
		redirect: () => '/settings/external-account?service=concrnt',
	}, {
		path: '/hidden-reactions',
		name: 'hidden-reactions',
		component: page(() => import('@/pages/settings/hidden-reactions-manage.vue')),
	}, {
		path: '/account-stats',
		name: 'other',
		component: page(() => import('@/pages/settings/account-stats.vue')),
	}, {
		path: '/cherrypick',
		name: 'cherrypick',
		component: page(() => import('@/pages/settings/cherrypick.vue')),
	}, {
		// 旗鯖fork: 新しい設定画面の <カテゴリー> と <カテゴリー>/<ページ>。ほかの道筋を先に見るように、最後に置く
		path: '/:category',
		component: page(() => import('@/pages/settings-hub/outlet.vue')),
	}, {
		path: '/:category/:page',
		component: page(() => import('@/pages/settings-hub/outlet.vue')),
	}, {
		path: '/',
		component: page(() => import('@/pages/_empty_.vue')),
	}],
}, {
	path: '/hata-side-studio',
	name: 'hata-side-studio',
	// 旗鯖fork: UI C の配置はほかの UI と別に保存するため、専用の編集画面を開く。
	component: page(() => activeUi === 'code' ? import('@/pages/hata-side-studio-ui-c.vue') : import('@/pages/hata-side-studio.vue')),
	loginRequired: true,
}, {
	path: '/reset-password/:token?',
	component: page(() => import('@/pages/reset-password.vue')),
}, {
	path: '/signup-complete/:code',
	component: page(() => import('@/pages/signup-complete.vue')),
}, {
	path: '/verify-email/:code',
	component: page(() => import('@/pages/verify-email.vue')),
}, {
	// 旗鯖fork: コンカレントのアプリから戻ってログインするページ
	path: '/signin/concrnt',
	component: page(() => import('@/pages/signin-concrnt.vue')),
}, {
	path: '/announcements',
	component: page(() => import('@/pages/announcements.vue')),
}, {
	path: '/announcements/:announcementId',
	component: page(() => import('@/pages/announcement.vue')),
}, {
	path: '/about',
	component: page(() => import('@/pages/about.vue')),
	hash: 'initialTab',
}, {
	path: '/contact',
	component: page(() => import('@/pages/contact.vue')),
}, {
	path: '/about-misskey',
	component: page(() => import('@/pages/about-misskey.vue')),
}, {
	path: '/invite',
	name: 'invite',
	component: page(() => import('@/pages/invite.vue')),
}, {
	path: '/ads',
	component: page(() => import('@/pages/ads.vue')),
}, {
	path: '/theme-editor',
	component: page(() => import('@/pages/theme-editor.vue')),
	loginRequired: true,
}, {
	path: '/roles/:roleId',
	component: page(() => import('@/pages/role.vue')),
}, {
	path: '/user-tags/:tag',
	component: page(() => import('@/pages/user-tag.vue')),
}, {
	path: '/explore',
	name: 'explore',
	component: page(() => import('@/pages/explore.vue')),
	hash: 'initialTab',
}, {
	path: '/search',
	component: page(() => import('@/pages/search.vue')),
	query: {
		q: 'query',
		userId: 'userId',
		username: 'username',
		host: 'host',
		channel: 'channel',
		type: 'type',
		origin: 'origin',
	},
}, {
	// Legacy Compatibility
	path: '/authorize-follow',
	redirect: '/lookup',
	loginRequired: true,
}, {
	// Mastodon Compatibility
	path: '/authorize_interaction',
	redirect: '/lookup',
	loginRequired: true,
}, {
	path: '/lookup',
	component: page(() => import('@/pages/lookup.vue')),
	loginRequired: true,
}, {
	path: '/share',
	component: page(() => import('@/pages/share.vue')),
	loginRequired: true,
}, {
	path: '/api-console',
	component: page(() => import('@/pages/api-console.vue')),
	loginRequired: true,
}, {
	path: '/scratchpad',
	component: page(() => import('@/pages/scratchpad.vue')),
}, {
	path: '/preview',
	component: page(() => import('@/pages/preview.vue')),
}, {
	path: '/auth/:token',
	component: page(() => import('@/pages/auth.vue')),
}, {
	path: '/miauth/:session',
	component: page(() => import('@/pages/miauth.vue')),
	query: {
		callback: 'callback',
		name: 'name',
		icon: 'icon',
		permission: 'permission',
	},
}, {
	path: '/oauth/authorize',
	component: page(() => import('@/pages/oauth.vue')),
}, {
	path: '/tags/:tag',
	component: page(() => import('@/pages/tag.vue')),
}, {
	path: '/pages/new',
	component: page(() => import('@/pages/page-editor/page-editor.vue')),
	loginRequired: true,
}, {
	path: '/pages/edit/:initPageId',
	component: page(() => import('@/pages/page-editor/page-editor.vue')),
	loginRequired: true,
}, {
	path: '/pages',
	component: page(() => import('@/pages/pages.vue')),
}, {
	path: '/play/:id/edit',
	component: page(() => import('@/pages/flash/flash-edit.vue')),
	loginRequired: true,
}, {
	path: '/play/new',
	component: page(() => import('@/pages/flash/flash-edit.vue')),
	loginRequired: true,
}, {
	path: '/play/:id',
	component: page(() => import('@/pages/flash/flash.vue')),
}, {
	path: '/play',
	component: page(() => import('@/pages/flash/flash-index.vue')),
}, {
	path: '/gallery/:postId/edit',
	component: page(() => import('@/pages/gallery/edit.vue')),
	loginRequired: true,
}, {
	path: '/gallery/new',
	component: page(() => import('@/pages/gallery/edit.vue')),
	loginRequired: true,
}, {
	path: '/gallery/:postId',
	component: page(() => import('@/pages/gallery/post.vue')),
}, {
	path: '/gallery',
	component: page(() => import('@/pages/gallery/index.vue')),
}, {
	path: '/channels/:channelId/edit',
	component: page(() => import('@/pages/channel-editor.vue')),
	loginRequired: true,
}, {
	path: '/channels/new',
	component: page(() => import('@/pages/channel-editor.vue')),
	loginRequired: true,
}, {
	path: '/channels/:channelId',
	component: page(() => import('@/pages/channel.vue')),
}, {
	path: '/channels',
	component: page(() => import('@/pages/channels.vue')),
}, {
	// 旗鯖fork(2026-11-25): 従来の画面の前に、カスタム絵文字ポータルへの移動のお知らせを出す（従来の画面はそこからボタンで開く）
	path: '/custom-emojis-manager',
	component: page(() => import('@/pages/custom-emojis-manager-gate.vue')),
}, {
	path: '/avatar-decorations',
	name: 'avatarDecorations',
	component: page(() => import('@/pages/avatar-decorations.vue')),
}, {
	path: '/registry/keys/:domain/:path(*)?',
	component: page(() => import('@/pages/registry.keys.vue')),
}, {
	path: '/registry/value/:domain/:path(*)?',
	component: page(() => import('@/pages/registry.value.vue')),
}, {
	path: '/registry',
	component: page(() => import('@/pages/registry.vue')),
}, {
	path: '/install-extentions',
	redirect: '/install-extensions',
	loginRequired: true,
}, {
	path: '/install-extensions',
	component: page(() => import('@/pages/install-extensions.vue')),
	loginRequired: true,
}, {
	path: '/admin/user/:userId',
	component: iAmModerator ? page(() => import('@/pages/admin-user.vue')) : page(() => import('@/pages/not-found.vue')),
}, {
	path: '/admin/file/:fileId',
	component: iAmModerator ? page(() => import('@/pages/admin-file.vue')) : page(() => import('@/pages/not-found.vue')),
}, {
	path: '/admin',
	name: 'admin',
	component: iAmModerator ? page(() => import('@/pages/admin/index.vue')) : page(() => import('@/pages/not-found.vue')),
	children: [{
		path: '/overview',
		name: 'overview',
		component: page(() => import('@/pages/admin/overview.vue')),
	}, {
		path: '/users',
		name: 'users',
		component: page(() => import('@/pages/admin/users.vue')),
	}, {
		path: '/emojis',
		name: 'emojis',
		component: page(() => import('@/pages/custom-emojis-manager-gate.vue')),
	}, {
		path: '/emojis2',
		name: 'emojis2',
		component: page(() => import('@/pages/admin/custom-emojis-manager2-gate.vue')),
	}, {
		path: '/avatar-decorations',
		name: 'avatarDecorations',
		component: page(() => import('@/pages/avatar-decorations.vue')),
	}, {
		path: '/auto-renote',
		name: 'auto-renote',
		component: iAmAdmin ? page(() => import('@/pages/admin/auto-renote.vue')) : page(() => import('@/pages/not-found.vue')),
	}, {
		path: '/hatask',
		name: 'hatask',
		component: iAmAdmin ? page(() => import('@/pages/admin/hatask.vue')) : page(() => import('@/pages/not-found.vue')),
	}, {
		// 旗鯖fork: Hatask ホームのカルーセル・Apps のカルーセル・UI C の機能ハイライトを1ページにまとめた
		path: '/carousel-highlight',
		name: 'carousel-highlight',
		component: iAmAdmin ? page(() => import('@/pages/admin/carousel-highlight.vue')) : page(() => import('@/pages/not-found.vue')),
		query: {
			tab: 'tab',
		},
	}, {
		// 旗鯖fork: まとめる前の URL。文字列で書くと元の query が「?」でつながって壊れるので、関数で書く。
		path: '/hatagoes-carousel',
		redirect: () => '/admin/carousel-highlight?tab=home',
	}, {
		path: '/hatask-apps-carousel',
		redirect: () => '/admin/carousel-highlight?tab=apps',
	}, {
		path: '/ui-c-highlight',
		redirect: () => '/admin/carousel-highlight?tab=ui-c',
	}, {
		path: '/federation-job-queue',
		name: 'federationJobQueue',
		component: page(() => import('@/pages/admin/federation-job-queue.vue')),
	}, {
		path: '/job-queue',
		name: 'jobQueue',
		component: page(() => import('@/pages/admin/job-queue.vue')),
	}, {
		path: '/files',
		name: 'files',
		component: page(() => import('@/pages/admin/files.vue')),
	}, {
		path: '/federation',
		name: 'federation',
		component: page(() => import('@/pages/admin/federation.vue')),
	}, {
		path: '/announcements',
		name: 'announcements',
		component: page(() => import('@/pages/admin/announcements.vue')),
	}, {
		path: '/ads',
		name: 'ads',
		component: page(() => import('@/pages/admin/ads.vue')),
	}, {
		path: '/roles/:id/edit',
		name: 'roles',
		component: page(() => import('@/pages/admin/roles.edit.vue')),
	}, {
		path: '/roles/new',
		name: 'roles',
		component: page(() => import('@/pages/admin/roles.edit.vue')),
	}, {
		path: '/roles/:id',
		name: 'roles',
		component: page(() => import('@/pages/admin/roles.role.vue')),
	}, {
		path: '/roles',
		name: 'roles',
		component: page(() => import('@/pages/admin/roles.vue')),
	}, {
		path: '/database',
		name: 'database',
		component: page(() => import('@/pages/admin/database.vue')),
	}, {
		path: '/abuses',
		name: 'abuses',
		component: page(() => import('@/pages/admin/abuses.vue')),
	}, {
		path: '/modlog',
		query: { applicationId: 'applicationId' },
		name: 'modlog',
		component: page(() => import('@/pages/admin/modlog.vue')),
	}, {
		path: '/settings',
		name: 'settings',
		component: page(() => import('@/pages/admin/settings.vue')),
	}, {
		path: '/branding',
		name: 'branding',
		component: page(() => import('@/pages/admin/branding.vue')),
	}, {
		path: '/moderation',
		name: 'moderation',
		component: page(() => import('@/pages/admin/moderation.vue')),
	}, {
		path: '/email-settings',
		name: 'email-settings',
		component: page(() => import('@/pages/admin/email-settings.vue')),
	}, {
		path: '/object-storage',
		name: 'object-storage',
		component: page(() => import('@/pages/admin/object-storage.vue')),
	}, {
		path: '/security',
		name: 'security',
		component: page(() => import('@/pages/admin/security.vue')),
	}, {
		path: '/relays',
		name: 'relays',
		component: page(() => import('@/pages/admin/relays.vue')),
	}, {
		path: '/external-services',
		name: 'external-services',
		component: page(() => import('@/pages/admin/external-services.vue')),
	}, {
		path: '/performance',
		name: 'performance',
		component: page(() => import('@/pages/admin/performance.vue')),
	}, {
		path: '/invites',
		name: 'invites',
		component: page(() => import('@/pages/admin/invites.vue')),
	}, {
		path: '/abuse-report-notification-recipient',
		name: 'abuse-report-notification-recipient',
		component: page(() => import('@/pages/admin/abuse-report/notification-recipient.vue')),
	}, {
		path: '/system-webhook',
		name: 'system-webhook',
		component: page(() => import('@/pages/admin/system-webhook.vue')),
	}, {
		path: '/update',
		name: 'update',
		component: page(() => import('@/pages/admin/update.vue')),
	}, {
		path: '/consent-manager',
		name: 'consent-manager',
		component: page(() => import('@/pages/admin/consent-manager.vue')),
	}, {
		// 旗鯖fork: つみつみハタキュのみんなの素材
		path: '/hata-tower-materials',
		name: 'hata-tower-materials',
		component: page(() => import('@/pages/admin/hata-tower-materials.vue')),
	}, {
		path: '/support',
		name: 'support',
		component: iAmAdmin ? page(() => import('@/pages/admin/support.vue')) : page(() => import('@/pages/not-found.vue')),
	}, {
		path: '/registration-applications',
		name: 'registration-applications',
		component: page(() => import('@/pages/admin/registration-applications.vue')),
	}, {
		path: '/',
		component: page(() => import('@/pages/_empty_.vue')),
	}],
}, {
	path: '/my/auto-renote',
	name: 'my-auto-renote',
	component: page(() => import('@/pages/auto-renote.vue')),
	loginRequired: true,
}, {
	path: '/my/notifications',
	name: 'my-notifications',
	component: page(() => import('@/pages/notifications.vue')),
	query: { tab: 'initialTab' },
	loginRequired: true,
}, {
	// 旗鯖fork: 外部アカウント連携時に表示される、外部通知専用ページ
	path: '/my/external-notifications',
	name: 'my-external-notifications',
	component: page(() => import('@/pages/external-notifications.vue')),
	loginRequired: true,
}, {
	path: '/concrnt',
	name: 'concrnt',
	component: page(() => import('@/pages/concrnt.vue')),
	query: { tab: 'initialTab' },
	loginRequired: true,
}, {
	// 旗鯖fork: コンカレのプロフィールのページ（profile を省くと main）。
	path: '/concrnt/users/:ccid/:profile?',
	name: 'concrnt-user',
	component: page(() => import('@/pages/concrnt-user.vue')),
	loginRequired: true,
}, {
	// 旗鯖fork: コンカレの投稿の詳細のページ（uri は encodeURIComponent で 1 段にしたもの）。
	path: '/concrnt/messages/:uri',
	name: 'concrnt-message',
	component: page(() => import('@/pages/concrnt-message.vue')),
	loginRequired: true,
}, {
	path: '/my/favorites',
	name: 'my-favorites',
	component: page(() => import('@/pages/favorites.vue')),
	loginRequired: true,
}, {
	path: '/my/achievements',
	component: page(() => import('@/pages/achievements.vue')),
	loginRequired: true,
}, {
	path: '/my/drive/folder/:folder',
	component: page(() => import('@/pages/drive.vue')),
	loginRequired: true,
}, {
	path: '/my/drive',
	component: page(() => import('@/pages/drive.vue')),
	loginRequired: true,
}, {
	path: '/my/drive/file/:fileId',
	component: page(() => import('@/pages/drive.file.vue')),
	loginRequired: true,
}, {
	path: '/my/follow-requests',
	component: page(() => import('@/pages/follow-requests.vue')),
	loginRequired: true,
}, {
	path: '/my/lists/:listId',
	component: page(() => import('@/pages/my-lists/list.vue')),
	loginRequired: true,
}, {
	path: '/my/lists',
	component: page(() => import('@/pages/my-lists/index.vue')),
	loginRequired: true,
}, {
	path: '/my/clips',
	component: page(() => import('@/pages/my-clips/index.vue')),
	loginRequired: true,
}, {
	path: '/my/antennas/create',
	component: page(() => import('@/pages/my-antennas/create.vue')),
	loginRequired: true,
}, {
	path: '/my/antennas/:antennaId',
	component: page(() => import('@/pages/my-antennas/edit.vue')),
	loginRequired: true,
}, {
	path: '/my/antennas',
	component: page(() => import('@/pages/my-antennas/index.vue')),
	loginRequired: true,
}, {
	path: '/timeline/list/:listId',
	component: page(() => import('@/pages/user-list-timeline.vue')),
	loginRequired: true,
}, {
	path: '/timeline/antenna/:antennaId',
	component: page(() => import('@/pages/antenna-timeline.vue')),
	loginRequired: true,
}, {
	path: '/clicker',
	component: page(() => import('@/pages/clicker.vue')),
	loginRequired: true,
}, {
	path: '/games',
	component: page(() => import('@/pages/games.vue')),
	loginRequired: false,
}, {
	path: '/bubble-game',
	component: page(() => import('@/pages/drop-and-fusion.vue')),
	loginRequired: true,
}, {
	path: '/reversi',
	component: page(() => import('@/pages/reversi/index.vue')),
	loginRequired: false,
}, {
	path: '/reversi/g/:gameId',
	component: page(() => import('@/pages/reversi/game.vue')),
	loginRequired: false,
}, {
	// 旗鯖fork: スポンジ工房は未ログインでも遊べる。
	path: '/sponge-studio',
	component: page(() => import('@/pages/sponge-studio/index.vue')),
	loginRequired: false,
}, {
	// 旗鯖fork: つみつみハタキュ。一人用は未ログインでも遊べる。
	path: '/hatakyu-tower',
	component: page(() => import('@/pages/hatakyu-tower/index.vue')),
	loginRequired: false,
}, {
	path: '/hatakyu-tower/materials',
	component: page(() => import('@/pages/hatakyu-tower/materials.vue')),
	loginRequired: true,
}, {
	path: '/hatakyu-tower/room/:code',
	component: page(() => import('@/pages/hatakyu-tower/room.vue')),
	loginRequired: true,
}, {
	path: '/qr',
	component: page(() => import('@/pages/qr.vue')),
	loginRequired: true,
}, {
	path: '/debug',
	component: page(() => import('@/pages/debug.vue')),
	loginRequired: false,
}, {
	path: '/mfc-cheat-sheet',
	component: page(() => import('@/pages/mfc-cheat-sheet.vue')),
}, {
	path: '/keyboard-shortcuts',
	component: page(() => import('@/pages/keyboard-shortcut.vue')),
}, {
	// テスト用リダイレクト設定。ログイン中ユーザのプロフィールにリダイレクトする
	path: '/redirect-test',
	redirect: $i ? `@${$i.username}` : '/',
	loginRequired: true,
}, {
	path: '/hatabo',
	component: page(() => import('@/pages/hatabo.vue')),
	loginRequired: true,
}, {
	// Keep internal location out of route props so changing it retains the shell.
	path: '/hatagoes',
	component: page(() => import('@/pages/hatagoes.vue')),
	loginRequired: true,
}, {
	path: '/hatask',
	query: {
		tab: 'tab',
		notice: 'notice',
		from: 'from',
		action: 'action',
		// Hataskey UI 3 の右ペインから、選んだ気分・食事の枠を記録欄で選択済みにして開く。
		mood: 'mood',
		meal: 'meal',
	},
	component: page(() => import('@/pages/hatask.vue')),
	loginRequired: true,
}, {
	path: '/hatask/emotion-analysis',
	component: page(() => import('@/pages/hata-emotion-analysis.vue')),
	loginRequired: true,
}, {
	path: '/mascot',
	component: page(() => import('@/pages/mascot.vue')),
	loginRequired: true,
}, {
	path: '/hatafeed/beta',
	component: page(() => import('@/pages/hatafeed-beta.vue')),
	loginRequired: true,
}, {
	// 旗鯖fork: 廃止した HataSNSCordUI の旧入口。ブックマーク等から来ても行き止まりにしない。
	path: '/hatafeed/hatacording-ui',
	redirect: '/',
}, {
	path: '/earthquake',
	component: page(() => import('@/pages/earthquake.vue')),
	loginRequired: true,
}, {
	path: '/hatafeed/n/:number',
	component: page(() => import('@/pages/hatafeed.vue')),
	loginRequired: true,
}, {
	path: '/hatafeed/:issueId',
	component: page(() => import('@/pages/hatafeed.vue')),
	loginRequired: true,
}, {
	path: '/hatafeed',
	component: page(() => import('@/pages/hatafeed.vue')),
	query: { emojiRequestId: 'emojiRequestId', emojiChangeRequestId: 'emojiChangeRequestId', portal: 'portal', newEmoji: 'newEmoji' },
	loginRequired: true,
}, {
	// 旗鯖fork: Hatady(学習・読書記録ツール)。
	path: '/hatady',
	component: page(() => import('@/pages/hatady.vue')),
	loginRequired: true,
}, {
	path: '/:(*)',
	component: page(() => import('@/pages/not-found.vue')),
}] as const satisfies RouteDef[];

// 旗鯖fork: 以前の設定画面は /old/settings からだけ開く。子ページとログイン条件は通常の設定と共通。
const settings = routes.find(route => route.path === '/settings')!;
export const ROUTE_DEF = [{
	...settings,
	name: 'old-settings',
	path: '/old/settings',
	children: settings.children.map(child => child.path === '/concrnt'
		? { ...child, redirect: () => '/old/settings/external-account?service=concrnt' }
		: child),
	component: page(() => import('@/pages/settings-redesign/gateway.vue')),
}, ...routes] as const satisfies RouteDef[];

// 旗鯖fork: 道筋から部品を引けるように、先読みに表を渡す
registerPageRoutes(ROUTE_DEF);
