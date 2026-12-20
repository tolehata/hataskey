/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */
import { createApp, h, nextTick, reactive } from 'vue';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import WelcomeServerDescription from './WelcomeServerDescription.vue';

// Happy DOM は字を組まないので、説明の高さと 1 行の高さは試しから決める
const mocks = vi.hoisted(() => ({ metrics: vi.fn(() => ({ fullHeight: 48, lineHeight: 24 })) }));
vi.mock('./welcome-server-description.js', async importOriginal => ({
	...await importOriginal<typeof import('./welcome-server-description.js')>(),
	readDescriptionMetrics: mocks.metrics,
}));
vi.mock('@/i18n.js', () => ({ i18n: { ts: { showMore: 'もっと見る', showLess: '閉じる' } } }));

const observers: { callback: ResizeObserverCallback; targets: Element[] }[] = [];
let displayedHeight = 0;
let animate: ReturnType<typeof vi.fn>;
const cleanup = new Set<() => void>();

type Props = { text: string; lines: number; slack?: number; motion: boolean; toggle?: boolean; expanded?: boolean; textId?: string };

async function flush() {
	for (let index = 0; index < 3; index++) { await Promise.resolve(); await nextTick(); }
}

async function mount(initial: Props) {
	const props = reactive({ ...initial });
	const container = window.document.createElement('div');
	window.document.body.append(container);
	const app = createApp({ render: () => h(WelcomeServerDescription, { ...props }) });
	app.mount(container);
	const unmount = () => { if (cleanup.delete(unmount)) { app.unmount(); container.remove(); } };
	cleanup.add(unmount);
	await flush();
	const root = container.querySelector<HTMLElement>('[data-server-description]')!;
	return { props, root, text: root.querySelector<HTMLElement>('.peek-description-text')!, toggle: () => root.querySelector<HTMLButtonElement>('button') };
}

beforeEach(() => {
	mocks.metrics.mockImplementation(() => ({ fullHeight: 48, lineHeight: 24 }));
	observers.length = 0; displayedHeight = 0;
	vi.stubGlobal('ResizeObserver', class {
		readonly targets: Element[] = [];
		constructor(readonly callback: ResizeObserverCallback) { observers.push(this); }
		observe(target: Element) { this.targets.push(target); }
		unobserve() {}
		disconnect() { this.targets.length = 0; }
	});
	vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ height: displayedHeight, width: 320, top: 0, left: 0, right: 320, bottom: displayedHeight, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect);
	animate = vi.fn(() => ({ cancel: vi.fn(), finished: Promise.resolve() }));
	HTMLElement.prototype.animate = animate as unknown as HTMLElement['animate'];
});

afterEach(() => {
	for (const unmount of cleanup) unmount();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
	delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
});

describe('welcome server description', () => {
	test('leaves a short description whole without a toggle', async () => {
		const page = await mount({ text: '短い説明', lines: 6, slack: 2, motion: true, toggle: true });
		expect(page.text.textContent).toBe('短い説明');
		expect(page.root.dataset.collapsible).toBe('false');
		expect(page.root.dataset.expanded).toBe('false');
		expect(page.toggle()).toBeNull();
	});

	test('folds a long description by default and opens it smoothly from its own toggle', async () => {
		mocks.metrics.mockImplementation(() => ({ fullHeight: 480, lineHeight: 24 }));
		const page = await mount({ text: '長い説明', lines: 6, slack: 2, motion: true, toggle: true, textId: 'peek-server-description' });
		expect(page.root.dataset.collapsible).toBe('true');
		expect(page.root.dataset.expanded).toBe('false');
		expect(page.text.id).toBe('peek-server-description');
		const toggle = page.toggle()!;
		expect(toggle.getAttribute('aria-expanded')).toBe('false');
		expect(toggle.getAttribute('aria-controls')).toBe('peek-server-description');
		expect(toggle.textContent?.trim()).toBe('もっと見る');
		expect(toggle.querySelector('.ti-chevron-down')).not.toBeNull();

		displayedHeight = 144;
		toggle.click(); await flush();
		expect(page.root.dataset.expanded).toBe('true');
		expect(toggle.getAttribute('aria-expanded')).toBe('true');
		expect(toggle.textContent?.trim()).toBe('閉じる');
		expect(animate.mock.contexts.at(-1)).toBe(page.text);
		expect(animate.mock.calls.at(-1)![0]).toEqual([{ maxHeight: '144px' }, { maxHeight: '480px' }]);

		displayedHeight = 480;
		toggle.click(); await flush();
		expect(page.root.dataset.expanded).toBe('false');
		expect(toggle.textContent?.trim()).toBe('もっと見る');
		expect(animate.mock.calls.at(-1)![0]).toEqual([{ maxHeight: '480px' }, { maxHeight: '144px' }]);
	});

	test('reverses from the displayed height when toggled mid-way', async () => {
		mocks.metrics.mockImplementation(() => ({ fullHeight: 480, lineHeight: 24 }));
		const page = await mount({ text: '長い説明', lines: 6, slack: 2, motion: true, toggle: true });
		const opening = { cancel: vi.fn(), finished: Promise.resolve() };
		animate.mockReturnValueOnce(opening);
		displayedHeight = 144;
		page.toggle()!.click(); await flush();
		displayedHeight = 300;
		page.toggle()!.click(); await flush();
		expect(opening.cancel).toHaveBeenCalled();
		expect(animate.mock.calls.at(-1)![0]).toEqual([{ maxHeight: '300px' }, { maxHeight: '144px' }]);
	});

	test('switches at once while the entrance animation is paused', async () => {
		mocks.metrics.mockImplementation(() => ({ fullHeight: 480, lineHeight: 24 }));
		const page = await mount({ text: '長い説明', lines: 6, slack: 2, motion: false, toggle: true });
		page.toggle()!.click(); await flush();
		expect(page.root.dataset.expanded).toBe('true');
		expect(animate).not.toHaveBeenCalled();
	});

	test('follows an outside control without a toggle of its own', async () => {
		mocks.metrics.mockImplementation(() => ({ fullHeight: 120, lineHeight: 24 }));
		const page = await mount({ text: '長い説明', lines: 2, motion: true, expanded: false });
		expect(page.root.dataset.collapsible).toBe('true');
		expect(page.toggle()).toBeNull();
		displayedHeight = 48;
		page.props.expanded = true; await flush();
		expect(page.root.dataset.expanded).toBe('true');
		expect(animate.mock.calls.at(-1)![0]).toEqual([{ maxHeight: '48px' }, { maxHeight: '120px' }]);
		displayedHeight = 120;
		page.props.expanded = false; await flush();
		expect(page.root.dataset.expanded).toBe('false');
		expect(animate.mock.calls.at(-1)![0]).toEqual([{ maxHeight: '120px' }, { maxHeight: '48px' }]);
	});

	test('measures again when the text or the width changes', async () => {
		const page = await mount({ text: '短い説明', lines: 2, motion: true, toggle: true });
		expect(page.root.dataset.collapsible).toBe('false');
		mocks.metrics.mockImplementation(() => ({ fullHeight: 120, lineHeight: 24 }));
		page.props.text = '長い説明'; await flush();
		expect(page.root.dataset.collapsible).toBe('true');
		expect(page.toggle()).not.toBeNull();

		// 幅が広がって 2 行に収まった
		mocks.metrics.mockImplementation(() => ({ fullHeight: 48, lineHeight: 24 }));
		const observer = observers.find(item => item.targets.includes(page.root))!;
		observer.callback([{ contentRect: { width: 640 } } as ResizeObserverEntry], observer as unknown as ResizeObserver);
		await flush();
		expect(page.root.dataset.collapsible).toBe('false');
		expect(page.toggle()).toBeNull();
	});
});
