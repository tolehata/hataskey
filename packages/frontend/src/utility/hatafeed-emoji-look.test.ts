/* SPDX-License-Identifier: AGPL-3.0-only */
import { beforeEach, describe, expect, test, vi } from 'vitest';

const store = vi.hoisted(() => new Map<string, unknown>());
vi.mock('@/i.js', () => ({ $i: { id: 'me' } }));
vi.mock('@/i18n.js', async importOriginal => (await import('../../test/i18n-overlay.js')).overlayI18n(await importOriginal(), (() => {
	const text = new Proxy<Record<string, string>>({}, { get: (_target, key) => String(key) });
	return { i18n: { ts: { _hata: { _hatafeed: { _shared: text, _emojiChangeCommon: text, _emojiTerms: text } } }, tsx: { _hata: { _hatafeed: { _shared: {} } } } } };
})().i18n));
vi.mock('@/utility/intl-const.js', () => ({ versatileLang: 'ja-JP' }));
vi.mock('@/local-storage.js', () => ({ miLocalStorage: { getItemAsJson: (key: string) => store.get(key), setItemAsJson: (key: string, value: unknown) => { store.set(key, JSON.parse(JSON.stringify(value))); }, getItem: () => null, setItem: () => {} } }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/hatafeed-ui.js', () => ({ hataFeedNotify: vi.fn() }));
vi.mock('@/utility/hatagoes-pickers.js', () => ({ useHataGoesPickers: () => ({ selectDriveFiles: vi.fn() }) }));

import { formatEmojiClock, formatEmojiDay, formatEmojiDayHeading, formatEmojiFile, formatEmojiTime } from './hatafeed-emoji-format.js';
import { normalizeEmojiDraft, readDeviceDraft, readEmojiDraft, removeEmojiDraft, writeDeviceDraft, writeEmojiDraft } from './hatafeed-emoji-draft.js';
import { emojiReviewEventLabel, emojiReviewSince, emojiReviewSource, safeReviewUrl } from './hatafeed-emoji-review.js';
import { emojiTermsText, ownEmojiActions, ownEmojiProgress } from './hatafeed-own-emoji.js';
import { deriveEmojiName, emojiDraftFromRequest, isEmojiName } from './use-hatafeed-emoji-request.js';

const request = (status: string, extra: Record<string, unknown> = {}) => ({ id: 'r', createdAt: new Date(2026, 10, 21, 9, 5).toISOString(), status, name: 'hmm', aliases: ['うーん'], category: 'きもち', license: '自分で描いたもの', localOnly: false, isSensitive: false, sourceType: 'image', imageUrl: 'https://example.invalid/hmm.png', resolvedAt: null, resolvedComment: null, currentEmoji: undefined, latestChange: null, ...extra }) as never;
const at = (value: Date) => value.toISOString();

beforeEach(() => store.clear());

describe('絵文字の時刻と大きさの書き方', () => {
	test('11/24 18:02・11/24・13:42・今日と昨日の見出し', () => {
		const now = new Date(2026, 10, 24, 12, 0);
		expect(formatEmojiTime(at(new Date(2026, 10, 24, 18, 2)))).toBe('11/24 18:02');
		expect(formatEmojiDay(at(new Date(2026, 2, 4)))).toBe('3/04');
		expect(formatEmojiClock(at(new Date(2026, 10, 24, 9, 5)))).toBe('09:05');
		expect(formatEmojiDayHeading(at(new Date(2026, 10, 24, 0, 1)), now)).toBe('今日 11/24');
		expect(formatEmojiDayHeading(at(new Date(2026, 10, 23, 23, 59)), now)).toBe('昨日 11/23');
		expect(formatEmojiDayHeading(at(new Date(2026, 10, 22, 23, 59)), now)).toBe('11/22');
		expect(formatEmojiFile({ id: 'f', name: 'a.png', url: 'https://example.invalid/a.png', size: 24576, width: 128, height: 128 })).toBe('128 × 128 ・ 24 KB');
		expect(formatEmojiFile({ id: 'f', name: 'a.png', url: 'https://example.invalid/a.png', size: 1572864, width: null, height: null })).toBe('1.5 MB');
	});
});

describe('自分の申請の見せ方', () => {
	test('進捗の3段：状態ごとの名前と日付', () => {
		const label = (status: string, extra?: Record<string, unknown>) => ownEmojiProgress(request(status, extra)).map(item => `${item.label}:${item.state}:${item.at ? formatEmojiDay(item.at) : '—'}`);
		const resolvedAt = at(new Date(2026, 10, 22, 9, 5));
		expect(label('pending')).toEqual(['申請:done:11/21', '確認中:now:—', '登録:later:—']);
		expect(label('held', { resolvedAt })).toEqual(['申請:done:11/21', '保留:now:11/22', '登録:later:—']);
		expect(label('approved', { resolvedAt })).toEqual(['申請:done:11/21', '確認:done:11/22', '登録:done:11/22']);
		expect(label('rejected', { resolvedAt })).toEqual(['申請:done:11/21', '確認:done:11/22', 'リジェクト:off:11/22']);
		expect(label('cancelled', { cancelledAt: resolvedAt })).toEqual(['申請:done:11/21', '取り消し:off:11/22', '登録:later:—']);
	});

	test('修正して再申請は、できるときだけ操作に出る', () => {
		const ids = (...args: Parameters<typeof request>) => ownEmojiActions(request(...args)).map(item => item.id);
		expect(ids('held', { canResubmit: true })).toEqual(['cancel', 'resubmit']);
		expect(ids('rejected', { canResubmit: true })).toEqual(['resubmit']);
		expect(ids('rejected', { canResubmit: false })).toEqual([]);
		expect(ids('pending')).toEqual(['cancel']);
	});

	test('利用規約の同意', () => {
		const termsAcceptedAt = at(new Date(2026, 10, 10, 13, 50));
		expect(emojiTermsText({ termsRequired: true, termsAcceptedAt })).toBe('同意済み 11/10');
		expect(emojiTermsText({ termsRequired: true, termsAcceptedAt }, true)).toBe('同意済み 11/10 13:50');
		expect(emojiTermsText({ termsRequired: false, termsAcceptedAt: null })).toBe('申請時は規約URLが未設定');
		expect(emojiTermsText({ termsRequired: null, termsAcceptedAt: null })).toBe('同意の記録なし');
	});
});

describe('申請の名前と書きかけ', () => {
	test('使える名前だけを通す', () => {
		expect(deriveEmojiName('My Cat-01.PNG')).toBe('my_cat_01');
		expect(deriveEmojiName('ねこ.png')).toBe('');
		expect(['hata_wave', 'a1'].every(isEmojiName)).toBe(true);
		expect(['Hata', 'neko-nod', '', 'ねこ', 'a b'].some(isEmojiName)).toBe(false);
	});

	test('旧いウィザードの書きかけも読む。画像が無いのに先の手順へは進めない', () => {
		expect(normalizeEmojiDraft({ step: 2, sourceType: 'image', fileId: 'f1', previewUrl: 'https://example.invalid/a.png', name: 'a', category: 'きもち', tagsRaw: 'ねこ  うなずき ねこ', license: 'l' })).toMatchObject({ step: 2, source: 'image', file: { id: 'f1', url: 'https://example.invalid/a.png' }, tags: ['ねこ', 'うなずき'], newCategory: null });
		expect(normalizeEmojiDraft({ step: 3, name: 'a' })).toMatchObject({ step: 1, file: null });
		expect(normalizeEmojiDraft({ step: 4, source: 'image', file: { id: 'f', url: 'javascript:alert(1)' } })).toMatchObject({ step: 1, file: null });
		expect(normalizeEmojiDraft('x')).toBeNull();
	});

	test('書きかけは id ごと。空なら残さない。審査の書きかけも同じ場所', () => {
		const draft = emojiDraftFromRequest(request('rejected', { fileId: 'f9' }));
		expect(draft).toMatchObject({ source: 'image', file: { id: 'f9' }, name: 'hmm', category: 'きもち', tags: ['うーん'] });
		writeEmojiDraft('one', draft);
		writeDeviceDraft('two', { changes: {} });
		expect(readEmojiDraft('one')?.draft.name).toBe('hmm');
		expect(readDeviceDraft('two')).toEqual({ changes: {} });
		writeEmojiDraft('one', { ...draft, file: null, name: '', license: '', tags: [] });
		expect(readEmojiDraft('one')).toBeNull();
		removeEmojiDraft('two');
		expect(readDeviceDraft('two')).toBeNull();
	});

	test('画像が消えた申請の再申請は、画像を選び直す', () => {
		expect(emojiDraftFromRequest(request('rejected', { fileId: null, imageUrl: null })).file).toBeNull();
		expect(emojiDraftFromRequest(request('rejected', { sourceType: 'remote', originalUrl: 'https://remote.invalid/x.png', remoteHost: 'remote.invalid' }))).toMatchObject({ source: 'remote', remote: { name: 'hmm', host: 'remote.invalid', url: 'https://remote.invalid/x.png' } });
	});
});

describe('審査の見せ方', () => {
	test('今週は月曜から、今月は1日から', () => {
		const tuesday = new Date(2026, 10, 24, 15, 0);
		const sunday = new Date(2026, 10, 29, 15, 0);
		expect(emojiReviewSince('week', tuesday)).toEqual(new Date(2026, 10, 23));
		expect(emojiReviewSince('week', sunday)).toEqual(new Date(2026, 10, 23));
		expect(emojiReviewSince('month', tuesday)).toEqual(new Date(2026, 10, 1));
		expect(emojiReviewSince('all', tuesday)).toBeNull();
	});

	test('出典・経過の名前・開いてよいリンク', () => {
		expect(emojiReviewSource({ kind: 'add', license: 'CC BY 4.0', remoteHost: 'social.example' })).toBe('social.example（CC BY 4.0）');
		expect(emojiReviewSource({ kind: 'add', license: ' ', remoteHost: null })).toBe('出典の記載なし');
		expect(emojiReviewSource({ kind: 'withdraw', license: null, remoteHost: null })).toBe('取り下げのため対象外');
		expect(['pending', 'approved', 'held', 'rejected'].map(status => emojiReviewEventLabel(status as never))).toEqual(['申請', '承認', '保留', 'リジェクト']);
		expect(safeReviewUrl('https://example.invalid/terms')).toBe('https://example.invalid/terms');
		expect([safeReviewUrl('javascript:alert(1)'), safeReviewUrl('not a url'), safeReviewUrl(null)]).toEqual([null, null, null]);
	});
});
