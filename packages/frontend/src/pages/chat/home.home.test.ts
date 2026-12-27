/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, h } from 'vue';
import { afterEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ popupMenu: vi.fn() }));
vi.mock('@/os.js', () => ({ popupMenu: mocks.popupMenu }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: new Proxy({}, { get: () => new Proxy({}, { get: () => '' }) }) } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async () => []) }));
vi.mock('@/i.js', () => ({ ensureSignin: () => ({ id: 'me', policies: { chatAvailability: 'available' } }) }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: vi.fn() }));
vi.mock('@/utility/device-kind.js', () => ({ deviceKind: 'desktop' }));
vi.mock('./XMessage.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInput.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkFoldableSection.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkChatHistories.vue', () => ({ default: { render: () => null } }));

import { globalEvents } from '@/events.js';
import Home from './home.home.vue';

function mount() {
	const app = createApp({ render: () => h(Home) });
	app.config.warnHandler = () => {};
	app.mount(window.document.createElement('div'));
	return () => app.unmount();
}

let unmount = () => {};
afterEach(() => unmount());

test('タブを行き来したあとも、作成のメニューは 1 つだけ開く', () => {
	mount()();
	mount()();
	unmount = mount();
	globalEvents.emit('createChat', new MouseEvent('click'));
	expect(mocks.popupMenu).toHaveBeenCalledTimes(1);
	unmount();
	unmount = () => {};
	expect(globalEvents.listenerCount('createChat')).toBe(0);
});
