/* SPDX-License-Identifier: AGPL-3.0-only */
import { createApp, h, nextTick, ref } from 'vue';
import type { App } from 'vue';
import type { Locale } from '../../../../../locales/index.js';
import { afterEach, describe, expect, it, vi } from 'vitest';
import HataskFlowerFestival from './HataskFlowerFestival.vue';
import HataskWateringCan from './HataskWateringCan.vue';
import type { HataskFlowerFestival as Festival } from '@/utility/hatask-flower-v2.js';
import { i18n } from '@/i18n.js';
import { popupMenu } from '@/os.js';

// Keep I18n, Mfm, and MkCustomEmoji real; isolate their unrelated application services.
vi.mock('@/i18n.js', async () => {
	const { default: catalog } = await import('../../../../../locales/ja-JP.yml?raw');
	const { load } = await import('js-yaml');
	const { I18n } = await import('@@/js/i18n.js');
	return { i18n: new I18n(load(catalog) as Locale) };
});
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/preferences.js', () => ({ prefer: { s: { showingAnimatedImages: 'always', advancedMfm: true, animatedMfm: true } } }));
vi.mock('@/custom-emojis.js', async () => {
	const { ref } = await import('vue');
	const emoji = { name: 'flower', url: 'https://local.test/flower.svg' };
	return { customEmojis: ref([emoji]), customEmojisMap: new Map([['flower', emoji]]) };
});
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string) => url, getStaticImageUrl: (url: string) => url }));
vi.mock('@/os.js', () => ({ popupMenu: vi.fn() }));
vi.mock('@/i.js', () => ({ $i: null }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn(), misskeyApiGet: vi.fn() }));
vi.mock('@/utility/copy-to-clipboard.js', () => ({ copyToClipboard: vi.fn() }));
vi.mock('@/utility/emoji-palette.js', () => ({ addToEmojiPalette: vi.fn() }));
vi.mock('@/utility/emoji-mute.js', async () => {
	const { ref } = await import('vue');
	return { makeEmojiMuteKey: () => '', checkMuted: () => ref(false), mute: vi.fn(), unmute: vi.fn() };
});
vi.mock('@/components/MkCustomEmojiDetailedDialog.vue', () => ({ default: {} }));
vi.mock('@/pages/emoji-edit-dialog.vue', () => ({ default: {} }));
vi.mock('@/components/global/MkA.vue', () => ({ default: {} }));
vi.mock('@/components/global/MkUrl.vue', () => ({ default: {} }));
vi.mock('@/components/global/MkTime.vue', () => ({ default: {} }));
vi.mock('@/components/global/MkEmoji.vue', () => ({ default: {} }));
vi.mock('@/components/MkLink.vue', () => ({ default: {} }));
vi.mock('@/components/MkMention.vue', () => ({ default: {} }));
vi.mock('@/components/MkCode.vue', () => ({ default: {} }));
vi.mock('@/components/MkCodeInline.vue', () => ({ default: {} }));
vi.mock('@/components/MkGoogle.vue', () => ({ default: {} }));
vi.mock('@/components/MkSparkle.vue', () => ({ default: {} }));

let app: App | undefined;
const originalCopy = i18n.ts._hata._hatask._flowerFestival.participantPoured;
afterEach(() => {
	app?.unmount();
	app = undefined;
	vi.useRealTimers();
	document.body.innerHTML = '';
	i18n.ts._hata._hatask._flowerFestival.participantPoured = originalCopy;
	vi.clearAllMocks();
});

async function mount(names: (string | null)[], overrides: Partial<Festival> = {}) {
	const festival: Festival = {
		id: 'festival', season: 'spring', total: 25, goal: 100,
		startsAt: '2026-02-28T15:00:00Z', endsAt: '2026-05-31T15:00:00Z', bloomedAt: null,
		participated: true, seedReceived: false,
		recentParticipants: names.map((name, index) => ({ id: `person-${index}`, username: `user${index}`, name })),
		...overrides,
	};
	const root = document.createElement('div');
	document.body.append(root);
	app = createApp({ render: () => h(HataskFlowerFestival, { festival, animations: false }) });
	app.mount(root);
	await nextTick();
	return root;
}

// Read the participant sentence, excluding its decorative first-character avatar.
const sentences = (root: HTMLElement) => [...root.querySelectorAll('span[aria-hidden="true"]')].map(avatar => avatar.nextElementSibling!);

describe('flower festival rules', () => {
	const boost = { multiplier: 3, startsAt: '2026-05-01T01:00:00Z', endsAt: '2026-05-01T02:00:00Z' };

	it('changes from a scheduled boost to triple progress at the start, and removes it at the deadline', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(Date.parse(boost.startsAt) - 1);
		const root = await mount([], { boost });
		expect(root.textContent).toContain('3倍ブースト予定');
		await vi.advanceTimersByTimeAsync(1);
		expect(root.textContent).toContain('花壇に注いだ1しずくを3しずく分として数えます');
		expect(root.textContent).not.toContain('ブースト予定');
		await vi.advanceTimersByTimeAsync(3_600_000);
		expect(root.querySelector('[data-festival-boost]')).toBeNull();
	});

	it('hides boosts when the shared garden is already in bloom', async () => {
		vi.useFakeTimers();
		vi.setSystemTime(Date.parse(boost.startsAt));
		const root = await mount([], { boost, bloomedAt: boost.startsAt, seedReceived: true });
		expect(root.textContent).toContain('満開になりました');
		expect(root.querySelector('[data-festival-boost]')).toBeNull();
	});

	it('shows the multiplier at the watering can only for the community garden and pours into the selected target', async () => {
		const root = window.document.body.appendChild(window.document.createElement('div'));
		const target = ref<'self' | 'festival'>('self');
		const onPour = vi.fn();
		const label = i18n.tsx._hata._hatask._flowerFestival.waterBoost({ multiplier: '3' });
		app = createApp({ render: () => h(HataskWateringCan, {
			drops: 2, modelValue: target.value, 'onUpdate:modelValue': value => { target.value = value; },
			festivalBoostLabel: label, onPour,
		}) });
		app.mount(root);
		const button = (text: string) => [...root.querySelectorAll('button')].find(node => node.textContent === text)!;
		expect(root.textContent).not.toContain(label);
		button('水をあげる').click();
		expect(onPour).toHaveBeenLastCalledWith('self');
		button('みんなの花壇').click();
		await nextTick();
		expect(root.textContent).toContain(label);
		button('花壇に注ぐ').click();
		expect(onPour).toHaveBeenLastCalledWith('festival');
	});

	it('shows the goal and deadline for this festival, who earns a seed, and what carries over', async () => {
		const root = await mount([]);
		const button = root.querySelector<HTMLButtonElement>('button[aria-label="花まつりのしくみ"]');
		expect(button?.getAttribute('aria-expanded')).toBe('false');
		button!.click();
		await nextTick();
		const balloon = window.document.getElementById(button!.getAttribute('aria-controls')!);
		expect(button!.getAttribute('aria-expanded')).toBe('true');
		expect(balloon?.style.display).not.toBe('none');
		const sections = [...balloon!.querySelectorAll('dd')].map(section => section.textContent);
		expect(sections[0]).toContain('合計100しずく');
		expect(sections[0]).toMatch(/6月1日\s*0:00/);
		expect(sections[1]).toMatch(/1しずく以上.*月見草.*1つ/);
		expect(sections[2]).toContain('次の季節は0から');
		expect(sections[2]).toContain('手元のしずくと獲得済みの種は残ります');
		button!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await nextTick();
		expect(button!.getAttribute('aria-expanded')).toBe('false');
		expect(balloon?.style.display).toBe('none');
	});
});

describe('flower festival participant names', () => {
	it('renders a local custom emoji image inside the translated participant sentence without an emoji menu', async () => {
		const root = await mount(['花好き :flower:']);
		const sentence = sentences(root)[0];
		const emoji = sentence.querySelector('img');
		expect(emoji?.getAttribute('src')).toBe('https://local.test/flower.svg');
		expect(emoji?.getAttribute('alt')).toBe(':flower:');
		expect(sentence.textContent).toBe(originalCopy.replace('{name}', '花好き '));
		emoji?.click();
		expect(popupMenu).not.toHaveBeenCalled();
	});

	it('preserves unknown shortcodes and falls back to a shortcode when an image fails', async () => {
		const root = await mount(['名前 :missing: :flower:']);
		const sentence = sentences(root)[0];
		// 未知のショートコードも、まず絵文字名の画像を試し、取得できなければショートコードを表示する。
		expect(sentence.querySelectorAll('img')).toHaveLength(2);
		for (let attempt = 0; attempt < 3 && sentence.querySelector('img'); attempt++) {
			for (const image of sentence.querySelectorAll('img')) image.dispatchEvent(new Event('error'));
			await nextTick();
		}
		expect(sentence.querySelector('img')).toBeNull();
		expect(sentence.textContent).toBe(originalCopy.replace('{name}', '名前 :missing: :flower:'));
	});

	it.each([null, ''])('uses the username when the display name is %s', async (name) => {
		const root = await mount([name]);
		expect(sentences(root)[0].textContent).toBe(originalCopy.replace('{name}', 'user0'));
	});

	it('keeps markup literal while still rendering emoji', async () => {
		const name = '**bold** $[spin text] <img src=x onerror=alert(1)> :flower:';
		const root = await mount([name]);
		const sentence = sentences(root)[0];
		expect(sentence.textContent).toBe(originalCopy.replace('{name}', name.replace(':flower:', '')));
		expect(sentence.querySelector('strong, script, img[onerror]')).toBeNull();
		expect(sentence.querySelectorAll('img')).toHaveLength(1);
	});

	it('honors translated placeholder order and caps recent participants at five', async () => {
		i18n.ts._hata._hatask._flowerFestival.participantPoured = 'Poured: {name} — thank you' as typeof originalCopy;
		const root = await mount(['one :flower:', 'two', 'three', 'four', 'five', 'six']);
		expect(sentences(root)).toHaveLength(5);
		expect(sentences(root)[0].textContent).toBe('Poured: one  — thank you');
		expect(sentences(root)[0].querySelector('img')?.alt).toBe(':flower:');
		expect(root.textContent).not.toContain('six');
	});
});

it.each([
	['spring', 'ディモルフォセカ'], ['summer', 'サギソウ'], ['autumn', 'ネリネ'], ['winter', 'シンビジウム'],
] as const)('shows the %s reward in the help and summary', async (season, rewardFlower) => {
	const root = await mount([], { season, rewardFlower });
	expect(root.querySelector('dl')?.textContent).toContain(`「${rewardFlower}」`);
	expect(root.querySelector('small.summary')?.textContent ?? root.textContent).toContain(`参加者全員に「${rewardFlower}」の種`);
});

it('shows the delivered seasonal reward', async () => {
	const root = await mount([], { season: 'winter', rewardFlower: 'シンビジウム', bloomedAt: '2026-12-10T00:00:00Z', seedReceived: true });
	expect(root.textContent).toContain('限定の「シンビジウム」の種が届きました');
});
