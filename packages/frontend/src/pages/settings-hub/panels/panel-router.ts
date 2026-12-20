/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { provide } from 'vue';
import { DI } from '@/di.js';
import { provideMetadataReceiver } from '@/page.js';
import { useRouter } from '@/router.js';
import type { Router } from '@/router.js';

/**
 * パネルに差し込んだ以前の画面の部品が、以前の画面の道筋（/settings/plugin など）へ移ろうとしたら、パネルの中の表示を替える。
 * routes は、道筋（? より前）ごとの、代わりにすること。ほかの道筋は、そのまま設定を開いている所のルーターへ渡す
 */
export function providePanelRoutes(routes: Record<string, () => void>): void {
	const router = useRouter();
	const intercept = (path: string): boolean => {
		const handle = routes[path.split(/[?#]/, 1)[0]];
		handle?.();
		return handle != null;
	};
	provide(DI.router, new Proxy(router, {
		get(target, prop) {
			if (prop === 'push' || prop === 'pushByPath') {
				return (path: string, ...rest: unknown[]) => {
					if (!intercept(path)) (Reflect.get(target, prop, target) as (...args: unknown[]) => unknown).call(target, path, ...rest);
				};
			}
			const value = Reflect.get(target, prop, target);
			return typeof value === 'function' ? value.bind(target) : value;
		},
	}) as Router);
}

/** 差し込んだ以前の画面の部品は definePage でウィンドウやデッキの列の見出しを変えるので、このパネルの中で受けて捨てる */
export function keepPanelTitle(): void {
	provideMetadataReceiver(() => {});
}
