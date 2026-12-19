/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, h, provide, ref } from 'vue';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { leaveBlockersFor, useLeaveBlocker } from './leave-blockers.js';
import { DI } from '@/di.js';
import { createCloseGuards } from '@/utility/close-guards.js';

const unmounts: (() => void)[] = [];
afterEach(() => {
	for (const unmount of unmounts.splice(0)) unmount();
});

/** useLeaveBlocker を使う部品を、ページの窓（closeGuards）の中か外に置く */
function mount(opts: { inWindow: boolean; pending: () => boolean; confirm: () => Promise<boolean> }) {
	const guards = createCloseGuards();
	const Panel = defineComponent({
		setup() {
			useLeaveBlocker({ leaves: () => opts.pending(), confirm: opts.confirm, pending: opts.pending });
			return () => h('div');
		},
	});
	const Root = defineComponent({
		setup() {
			if (opts.inWindow) provide(DI.pageWindowCloseGuard, guards.add);
			return () => h(Panel);
		},
	});
	const app = createApp(Root);
	app.mount(window.document.createElement('div'));
	unmounts.push(() => app.unmount());
	return { guards, unmount: () => app.unmount() };
}

describe('useLeaveBlocker', () => {
	test('窓の中では、未保存のときだけ、窓を閉じる前に聞く', async () => {
		const pending = ref(false);
		const confirm = vi.fn(async () => false);
		const { guards } = mount({ inWindow: true, pending: () => pending.value, confirm });
		expect(await guards.beforeClose()).toBe(true);
		expect(confirm).not.toHaveBeenCalled();
		pending.value = true;
		expect(await guards.beforeClose()).toBe(false);
		expect(confirm).toHaveBeenCalledOnce();
		confirm.mockResolvedValueOnce(true);
		expect(await guards.beforeClose()).toBe(true);
	});

	test('外したら、窓にも設定の中の移動にも聞かない', async () => {
		const confirm = vi.fn(async () => false);
		const { guards, unmount } = mount({ inWindow: true, pending: () => true, confirm });
		expect(leaveBlockersFor('/settings/notify')).toHaveLength(1);
		unmount();
		expect(await guards.beforeClose()).toBe(true);
		expect(leaveBlockersFor('/settings/notify')).toHaveLength(0);
		expect(confirm).not.toHaveBeenCalled();
	});

	test('窓の外でも、設定の中の移動では聞く', () => {
		mount({ inWindow: false, pending: () => true, confirm: async () => true });
		expect(leaveBlockersFor('/settings/notify')).toHaveLength(1);
	});
});
