/* SPDX-License-Identifier: AGPL-3.0-only */
import { describe, expect, it, vi } from 'vitest';
import { concrntBodyLayout, concrntDriveFiles, concrntNeedsPlayCover, concrntProxiedMediaUrl, concrntContentParts, concrntDisplayName, concrntFirstUrlInCfm, concrntQuoteOf, concrntShortcode, safeConcrntMediaUrl } from './content.js';
import { parseConcrntCfm } from './cfm.js';

vi.mock('@/utility/media-proxy.js', () => ({
	getProxiedImageUrl: (url: string, type?: string) => `https://proxy.example/${type ?? 'image'}?url=${encodeURIComponent(url)}`,
	getStaticImageUrl: (url: string) => `https://proxy.example/static?url=${encodeURIComponent(url)}`,
}));
const proxy = (url: string, type = 'image'): string => `https://proxy.example/${type}?url=${encodeURIComponent(url)}`;

describe('concrntProxiedMediaUrl', () => {
	it('wraps safe URLs the way Hataskey does for remote media', () => {
		expect(concrntProxiedMediaUrl('https://cdn.example/a.png', 'original')).toBe(proxy('https://cdn.example/a.png'));
		expect(concrntProxiedMediaUrl('https://cdn.example/a.png', 'preview')).toBe(proxy('https://cdn.example/a.png', 'preview'));
		expect(concrntProxiedMediaUrl('https://cdn.example/a.png', 'avatar')).toBe(proxy('https://cdn.example/a.png', 'avatar'));
		expect(concrntProxiedMediaUrl('https://cdn.example/a.png', 'emoji')).toBe(proxy('https://cdn.example/a.png', 'emoji'));
		expect(concrntProxiedMediaUrl('https://cdn.example/a.png', 'static')).toBe(proxy('https://cdn.example/a.png', 'static'));
	});
	it('never returns a URL for what safeConcrntMediaUrl refuses', () => {
		for (const bad of ['javascript:alert(1)', 'data:image/png;base64,AA', 'http://cdn.example/a.png', '', undefined, null]) {
			expect(concrntProxiedMediaUrl(bad, 'original')).toBeUndefined();
		}
	});
	it('puts the proxy URL, not the remote one, on the files MkMediaList opens', () => {
		const owner = { uri: 'cckv://x', createdAt: '2026-12-13T00:00:00Z' };
		const files = concrntDriveFiles(owner, [
			{ url: 'https://cdn.example/a.png', type: 'image/png', sensitive: false },
			{ url: 'https://cdn.example/v.mp4', type: 'video/mp4', thumbnailUrl: 'https://cdn.example/v.jpg', sensitive: false },
			{ url: 'http://cdn.example/b.png', type: 'image/png', thumbnailUrl: 'javascript:alert(1)', sensitive: false },
		]);
		// 安全でない画像は、url が空の壊れたファイルとしてビューアに渡さず、並びから外す。
		expect(files).toHaveLength(2);
		const [image, video] = files;
		expect(image.url).toBe(proxy('https://cdn.example/a.png'));
		expect(image.thumbnailUrl).toBe(proxy('https://cdn.example/a.png', 'preview'));
		expect(video.thumbnailUrl).toBe(proxy('https://cdn.example/v.jpg', 'preview'));
		expect(concrntNeedsPlayCover(image)).toBe(false);
		expect(concrntNeedsPlayCover(video)).toBe(false);
		const [bare] = concrntDriveFiles(owner, [{ url: 'https://cdn.example/v.mp4', type: 'video/mp4', sensitive: false }]);
		expect(bare.thumbnailUrl).toBeNull();
		expect(concrntNeedsPlayCover(bare)).toBe(true);
	});
});

describe('Concrnt timeline presentation helpers', () => {
	it('never falls back to an identifier for a missing name', () => {
		expect(concrntDisplayName('')).toBe('名前未設定のユーザー');
		expect(concrntDisplayName('  ')).toBe('名前未設定のユーザー');
		expect(concrntDisplayName('旗茶')).toBe('旗茶');
	});
	it('splits the trailing quote link written by publish()', () => {
		const uri = 'cckv://con1other/concrnt.world/profiles/work/posts/original';
		expect(concrntQuoteOf(`引用コメント\n\nhttps://concrnt.world/post/${encodeURIComponent(uri)}`)).toEqual({ body: '引用コメント', uri });
		expect(concrntQuoteOf('https://concrnt.world/post/%E0%A4%A')).toEqual({ body: 'https://concrnt.world/post/%E0%A4%A' });
		expect(concrntQuoteOf(`https://concrnt.world/post/${encodeURIComponent('javascript:alert(1)')}`).uri).toBeUndefined();
	});
	it('moves CFM images out of the text flow for the media viewer', () => {
		expect(concrntBodyLayout('本文\n\n![説明](https://cdn.example/a.png)')).toEqual({ parts: [{ type: 'text', text: '本文' }], images: [{ url: 'https://cdn.example/a.png', alt: '説明' }] });
	});
	it('keeps inserted shortcodes inside the CFM emoji grammar', () => {
		expect(concrntShortcode(':blob-cat:')).toBe('blob_cat');
		expect(concrntShortcode('ねこ')).toBe('__');
		expect(concrntShortcode('')).toBe('emoji');
	});
});

describe('Concrnt content rendering boundary', () => {
	it('recognizes HTTPS links and CFM images without converting surrounding text', () => {
		expect(concrntContentParts('前 [リンク](https://social.example/post)\n![説明](https://cdn.example/image.png) 後')).toEqual([
			{ type: 'text', text: '前 ' }, { type: 'link', text: 'リンク', url: 'https://social.example/post' },
			{ type: 'text', text: '\n' }, { type: 'image', text: '説明', url: 'https://cdn.example/image.png' }, { type: 'text', text: ' 後' },
		]);
	});
	it('leaves HTML and executable URL syntax as text', () => {
		const body = '<img src=x onerror=alert(1)> [危険](javascript:alert(1)) ![SVG](data:image/svg+xml,x)';
		expect(concrntContentParts(body)).toEqual([{ type: 'text', text: body }]);
	});
	it.each(['http://cdn.example/a', 'https://user:password@cdn.example/a', 'https://127.0.0.1/a', 'https://[::1]/a', 'https://files.internal/a', 'https://localhost/a'])('rejects unsafe media URL %s', url => {
		expect(safeConcrntMediaUrl(url)).toBeNull();
	});
	it('does not silently drop unsupported syntax', () => {
		const body = '**本文**\n```html\n<script>alert(1)</script>\n```';
		expect(concrntContentParts(body)).toEqual([{ type: 'text', text: body }]);
	});
	it('renders only explicitly supplied, safe custom emoji images', () => {
		expect(concrntContentParts(':hello: :missing: :bad:', { hello: { imageURL: 'https://cdn.example/hello.png' }, bad: { imageURL: 'javascript:alert(1)' } })).toEqual([
			{ type: 'emoji', text: ':hello:', url: 'https://cdn.example/hello.png' }, { type: 'text', text: ' :missing: :bad:' },
		]);
	});
});

describe('concrntFirstUrlInCfm', () => {
	it('ネタバレ・畳みの中の URL は数えない', () => {
		// 「||https://…||」は URL が後ろの「||」まで取るのでネタバレにならない（字とリンクとして見えている）。
		expect(concrntFirstUrlInCfm(parseConcrntCfm('|| https://spoiler.example/ ||'))).toBeUndefined();
		expect(concrntFirstUrlInCfm(parseConcrntCfm('||[見て](https://spoiler.example/)||'))).toBeUndefined();
		expect(concrntFirstUrlInCfm(parseConcrntCfm('<details>\n<summary>中</summary>\nhttps://details.example/\n</details>'))).toBeUndefined();
		expect(concrntFirstUrlInCfm(parseConcrntCfm('|| https://spoiler.example/ || 外 https://outside.example/'))).toBe('https://outside.example/');
	});
});
