/*
 * SPDX-FileCopyrightText: syuilo and misskey-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// 旗鯖fork: build するとこのファイルは _boot_ より先に動くので、URL を読む前に landing-hash が動くようここでも読み込む
import '@/utility/concrnt-signin/landing-hash.js';
import { ui } from '@@/js/config.js';
import { uiHistoryState } from '@/utility/active-ui.js';
import { inject } from 'vue';
import { page } from '@/router.definition.js';
import { $i } from '@/i.js';
import { Nirax } from '@/lib/nirax.js';
import { ROUTE_DEF } from '@/router.definition.js';
import { analytics } from '@/analytics.js';
import { DI } from '@/di.js';
import { hatagoesAddress, hatagoesInternalPath, isHatagoesPath, rememberHatagoesOrigin } from '@/utility/hatagoes-navigation.js';
import { isPopstateHeld } from '@/utility/popstate-hold.js';
import { hatagoesUsageScreenForPath, hatagoesUsageScreensForViewer, recordHatagoesScreenUsage } from '@/utility/hatagoes-launcher-usage.js';

export type Router = Nirax<typeof ROUTE_DEF>;

export function createRouter(fullPath: string): Router {
	const router = new Nirax(ROUTE_DEF, fullPath, !!$i, page(() => import('@/pages/not-found.vue')));
	// Browser back/forward uses replace. Returning from a linked profile must
	// retain the page where this HataGoes session originally started.
	router.addListener('push', ({ beforeFullPath, fullPath: nextPath }) => rememberHatagoesOrigin(router, beforeFullPath, nextPath));
	return router;
}

// 旗鯖fork: HataGoes は Hatask にまとめた。アドレスバーには /hatask を出し、ルーターの中は今まで通り /hatagoes で描く。
//   HataGoes のペインは createRouter で別のルーターを作って /hatask を「Hatask の画面」として描くので、読み替えるのはメインのルーターだけ。
//   navHook はほかの画面が差し替えるため使わず、pushByPath / replaceByPath と履歴への書き込みそのものを包む。
const toInternal = (fullPath: string): string => hatagoesInternalPath(fullPath) ?? fullPath;
const initialFullPath = window.location.pathname + window.location.search + window.location.hash;
export const mainRouter = createRouter(toInternal(initialFullPath));
const initialAddress = hatagoesAddress(mainRouter.getCurrentFullPath());
if (initialAddress !== initialFullPath) window.history.replaceState(window.history.state, '', initialAddress);
const pushMainByPath = mainRouter.pushByPath.bind(mainRouter);
const replaceMainByPath = mainRouter.replaceByPath.bind(mainRouter);
mainRouter.pushByPath = (fullPath, flag) => pushMainByPath(toInternal(fullPath), flag);
mainRouter.replaceByPath = fullPath => replaceMainByPath(toInternal(fullPath));

window.addEventListener('popstate', (event) => {
	const fullPath = window.location.pathname + window.location.search + window.location.hash;
	// 旗鯖fork: 設定に反映を待つ変更があるときは、離れてよいかを聞くまで移らない
	if (isPopstateHeld(fullPath)) return;
	mainRouter.replaceByPath(fullPath);
});

mainRouter.addListener('push', ctx => {
	window.history.pushState(uiHistoryState(ui, $i?.id), '', hatagoesAddress(ctx.fullPath));
});

mainRouter.addListener('replace', ctx => {
	window.history.replaceState(uiHistoryState(ui, $i?.id), '', hatagoesAddress(ctx.fullPath));
});

mainRouter.addListener('change', ctx => {
	if (_DEV_) console.log('mainRouter: change', ctx.fullPath);
	const routePath = ctx.fullPath.split(/[?#]/u, 1)[0];
	// These apps restore their actual internal tab after routing; their own tab
	// watchers account for it. Count only independent tool routes here.
	if ($i && !isHatagoesPath(ctx.fullPath) && !['/hatask', '/hatafeed', '/hatafeed/beta'].includes(routePath)) {
		const allowedScreens = hatagoesUsageScreensForViewer({ isAdmin: $i.isAdmin, isModerator: $i.isModerator, policies: $i.policies as Record<string, unknown> });
		const screen = hatagoesUsageScreenForPath(ctx.fullPath, allowedScreens);
		if (screen) recordHatagoesScreenUsage($i.id, screen.id, allowedScreens);
	}
	analytics.page({
		path: ctx.fullPath,
		title: ctx.fullPath,
	});
});

mainRouter.init();

export function useRouter(): Router {
	return inject(DI.router, null) ?? mainRouter;
}
