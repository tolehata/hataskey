/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const { upload, post, alert, prefs, UploadAbortedError } = vi.hoisted(() => ({
	upload: vi.fn(), post: vi.fn(), alert: vi.fn(), prefs: { uploadFolder: null as string | null },
	UploadAbortedError: class UploadAbortedError extends Error {},
}));
vi.mock('@/i18n.js', async () => ({ i18n: (await import('@/utility/hatask-test-i18n.js')).createTestHataskI18n() }));
vi.mock('@/utility/drive.js', () => ({ uploadFile: upload, UploadAbortedError }));
vi.mock('@/os.js', () => ({ post, alert }));
vi.mock('@/preferences.js', () => ({ prefer: { s: prefs } }));
// 本物の uploadFile（drive.ts）を読むときだけ使う、ログインした人・サーバーの決まり・つなぎの写し
vi.mock('@/i.js', () => ({ $i: { token: 'token', policies: { maxFileSizeMb: 10 } } }));
vi.mock('@/instance.js', () => ({ instance: { maxFileSize: 10 * 1024 * 1024 } }));
vi.mock('@/stream.js', () => ({ useStream: () => ({}) }));
vi.mock('@/utility/misskey-api.js', () => ({ misskeyApi: vi.fn() }));
vi.mock('@/utility/media-proxy.js', () => ({ getProxiedImageUrl: (url: string) => url }));

import { hataskRecapPostText, saveHataskRecapCard, shareHataskRecapCard } from './hatask-recap-share.js';

const png = () => new Blob(['x'], { type: 'image/png' });

beforeEach(() => {
	upload.mockReset();
	post.mockReset();
	alert.mockReset();
	prefs.uploadFolder = null;
});

/** 決まるまで待たない（50ms で決まらなければ pending） */
function settled(p: Promise<unknown>): Promise<'resolved' | 'rejected' | 'pending'> {
	return Promise.race([
		p.then(() => 'resolved' as const, () => 'rejected' as const),
		new Promise<'pending'>(resolve => window.setTimeout(() => resolve('pending'), 50)),
	]);
}

/** 上げ終わるのを外から決める upload の写し。abort は本物と同じく UploadAbortedError で落とす */
function pendingUpload(o: { rejectOnAbort?: boolean } = {}) {
	let resolve!: (file: unknown) => void;
	let reject!: (err: unknown) => void;
	const filePromise = new Promise((res, rej) => { resolve = res; reject = rej; });
	const abort = vi.fn(() => { if (o.rejectOnAbort ?? true) reject(new UploadAbortedError('Upload aborted')); });
	upload.mockReturnValue({ filePromise, abort });
	return { resolve, abort };
}

afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('hatask-recap-share', () => {
	test('投稿の本文はハッシュタグを入れた既定の文', () => {
		expect(hataskRecapPostText('はたすきー')).toBe('Recapを行いました！ #はたすきーRecap');
	});

	test('画像をドライブに上げてから、添付して投稿欄を開く', async () => {
		const file = { id: 'f1' };
		upload.mockReturnValue({ filePromise: Promise.resolve(file), abort: () => {} });
		await shareHataskRecapCard({ blob: new Blob(['x'], { type: 'image/png' }), year: 2026, serverName: 'はたすきー' });
		expect(upload).toHaveBeenCalledWith(expect.any(Blob), expect.objectContaining({ name: 'recap-2026.png' }));
		expect(post).toHaveBeenCalledWith({ initialText: 'Recapを行いました！ #はたすきーRecap', initialFiles: [file], instant: true });
	});

	test('投稿欄は書きかけの下書きを戻さず、書きかけも残す（instant）', async () => {
		upload.mockReturnValue({ filePromise: Promise.resolve({ id: 'f1' }), abort: () => {} });
		await shareHataskRecapCard({ blob: png(), year: 2026, serverName: 'Hataskey' });
		expect(post).toHaveBeenCalledWith(expect.objectContaining({ instant: true }));
		expect(post.mock.calls[0][0]).not.toHaveProperty('restoreDraft');
	});

	test('上げる先は、設定のアップロード先のフォルダ', async () => {
		prefs.uploadFolder = 'folder-1';
		upload.mockReturnValue({ filePromise: Promise.resolve({ id: 'f1' }), abort: () => {} });
		await shareHataskRecapCard({ blob: png(), year: 2031, serverName: 'Hataskey' });
		expect(upload).toHaveBeenCalledWith(expect.any(Blob), { name: 'recap-2031.png', folderId: 'folder-1' });
		expect(post).toHaveBeenCalledWith({ initialText: 'Recapを行いました！ #HataskeyRecap', initialFiles: [{ id: 'f1' }], instant: true });
	});

	test('上げるのに失敗したら投げて、投稿欄は開かない', async () => {
		upload.mockReturnValue({ filePromise: Promise.reject(new Error('upload failed')), abort: () => {} });
		await expect(shareHataskRecapCard({ blob: png(), year: 2026, serverName: 'はたすきー' })).rejects.toThrow('upload failed');
		expect(post).not.toHaveBeenCalled();
	});

	test('上げている途中で止めたら、上げるのも止め、投稿欄は開かない', async () => {
		const { abort } = pendingUpload();
		const ctl = new AbortController();
		const sharing = shareHataskRecapCard({ blob: png(), year: 2026, serverName: 'はたすきー', signal: ctl.signal });
		ctl.abort();
		await expect(sharing).rejects.toBeInstanceOf(UploadAbortedError);
		expect(abort).toHaveBeenCalledTimes(1);
		expect(post).not.toHaveBeenCalled();
	});

	test('止めた後に上げ終わっても、投稿欄は開かない', async () => {
		const { resolve } = pendingUpload({ rejectOnAbort: false });
		const ctl = new AbortController();
		const sharing = shareHataskRecapCard({ blob: png(), year: 2026, serverName: 'はたすきー', signal: ctl.signal });
		ctl.abort();
		resolve({ id: 'f1' });
		expect(await settled(sharing)).toBe('rejected');
		expect(post).not.toHaveBeenCalled();
	});

	test('はじめから止めてあれば、上げもしない', async () => {
		const ctl = new AbortController();
		ctl.abort();
		await expect(shareHataskRecapCard({ blob: png(), year: 2026, serverName: 'はたすきー', signal: ctl.signal })).rejects.toBeTruthy();
		expect(upload).not.toHaveBeenCalled();
		expect(post).not.toHaveBeenCalled();
	});

	test('止めなければ、上げ終わった後の signal は外す', async () => {
		pendingUpload().resolve({ id: 'f1' });
		const ctl = new AbortController();
		const remove = vi.spyOn(ctl.signal, 'removeEventListener');
		await shareHataskRecapCard({ blob: png(), year: 2026, serverName: 'はたすきー', signal: ctl.signal });
		expect(post).toHaveBeenCalledTimes(1);
		expect(remove).toHaveBeenCalledWith('abort', expect.any(Function));
	});

	test('投稿欄が閉じるのは待たずに返す', async () => {
		upload.mockReturnValue({ filePromise: Promise.resolve({ id: 'f1' }), abort: () => {} });
		post.mockReturnValue(new Promise(() => {}));
		await expect(shareHataskRecapCard({ blob: png(), year: 2026, serverName: 'はたすきー' })).resolves.toBeUndefined();
		expect(post).toHaveBeenCalledTimes(1);
	});

	test('保存は recap-{年}.png で端末に落とし、保存が始まった後に URL を戻す', () => {
		vi.useFakeTimers();
		const blob = png();
		const createObjectURL = vi.fn(() => 'blob:hatask-recap-card');
		const revokeObjectURL = vi.fn();
		vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });
		const clicked: { href: string; download: string; connected: boolean }[] = [];
		vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
			clicked.push({ href: this.getAttribute('href') ?? '', download: this.download, connected: this.isConnected });
		});

		saveHataskRecapCard({ blob, year: 2026 });
		expect(createObjectURL).toHaveBeenCalledWith(blob);
		expect(clicked).toEqual([{ href: 'blob:hatask-recap-card', download: 'recap-2026.png', connected: true }]);
		expect(window.document.querySelector('a[download]')).toBeNull();
		// すぐに戻すと保存が始まる前に消える端末があるので、少し待ってから戻す
		expect(revokeObjectURL).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1000);
		expect(revokeObjectURL).toHaveBeenCalledWith('blob:hatask-recap-card');
	});
});

describe('uploadFile（drive.ts）', () => {
	// 送るだけで、load も error も自分では出さない XMLHttpRequest の写し
	class FakeXhr {
		static last: FakeXhr | null = null;
		upload = {};
		status = 0;
		response: unknown = null;
		onload: ((ev: unknown) => void) | null = null;
		onerror: ((ev: unknown) => void) | null = null;
		constructor() {
			FakeXhr.last = this;
		}
		open() {}
		send() {}
		abort() {}
	}

	test('通信が切れて load が来ない（error だけが来る）ときも、知らせてから落ちる', async () => {
		vi.stubGlobal('XMLHttpRequest', FakeXhr);
		const drive = await vi.importActual<typeof import('@/utility/drive.js')>('@/utility/drive.js');
		const { filePromise } = drive.uploadFile(png(), { name: 'recap-2026.png' });
		FakeXhr.last!.onerror?.({ type: 'error' });
		expect(await settled(filePromise)).toBe('rejected');
		expect(alert).toHaveBeenCalledWith({ type: 'error', title: 'アップロード失敗' });
	});
});
