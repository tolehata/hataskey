/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { createApp, defineComponent, h, nextTick } from 'vue';
import { afterEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ popupMenu: vi.fn() }));
vi.mock('@/os.js', () => ({ popupMenu: mocks.popupMenu }));
vi.mock('@/i18n.js', () => ({ i18n: { ts: {
	startChat: 'start',
	_chat: { home: 'home', invitations: 'invitations', joiningRooms: 'joiningRooms', yourRooms: 'ownedRooms' },
} } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(async () => []) }));
vi.mock('@/i.js', () => {
	const $i = { id: 'me', policies: { chatAvailability: 'available' } };
	return { $i, ensureSignin: () => $i };
});
vi.mock('@/page.js', () => ({ definePage: vi.fn() }));
vi.mock('@/router.js', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/accounts.js', () => ({ updateCurrentAccount: vi.fn() }));
vi.mock('@/utility/device-kind.js', () => ({ deviceKind: 'desktop' }));
vi.mock('./XMessage.vue', () => ({ default: { render: () => null } }));
vi.mock('./home.invitations.vue', () => ({ default: { render: () => null } }));
vi.mock('./home.joiningRooms.vue', () => ({ default: { render: () => null } }));
vi.mock('./home.ownedRooms.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkPolkadots.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HataSlidingPill.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/HataPillLabel.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkButton.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInput.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkFoldableSection.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkInfo.vue', () => ({ default: { render: () => null } }));
vi.mock('@/components/MkChatHistories.vue', () => ({ default: { render: () => null } }));

import Home from './home.vue';

let unmount = () => {};
afterEach(() => unmount());

function mount() {
	const host = window.document.createElement('div');
	const app = createApp({ render: () => h(Home) });
	app.config.warnHandler = () => {};
	app.component('PageWithHeader', defineComponent({
		props: ['actions'],
		setup: (props, { slots }) => () => h('div', [
			...props.actions.map((action: { handler: (ev: MouseEvent) => void }) => h('button', { 'data-plus': '', onClick: action.handler })),
			slots.default?.(),
		]),
	}));
	app.component('MkAd', { render: () => null });
	app.mount(host);
	return { host, unmount: () => app.unmount() };
}

test('＋を押すと、どのタブでも、行き来したあとでも、メニューが 1 つだけ開く', async () => {
	// 画面を開き直しても重ならない
	mount().unmount();
	const view = mount();
	unmount = view.unmount;
	for (const tab of ['home', 'invitations', 'joiningRooms', 'ownedRooms', 'home']) {
		view.host.querySelector<HTMLButtonElement>(`button[title="${tab}"]`)!.click();
		await nextTick();
		mocks.popupMenu.mockClear();
		view.host.querySelector<HTMLButtonElement>('[data-plus]')!.click();
		expect(mocks.popupMenu, tab).toHaveBeenCalledTimes(1);
	}
});
