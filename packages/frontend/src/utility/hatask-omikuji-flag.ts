/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

// おみくじののぼり旗。柄は 2D で描いた 1 枚の絵、布は WebGL の網目で揺らす。

import type { OmikujiLuck } from '@/utility/hatask-omikuji.js';

/** 場面の座標。旗・竿・綱の位置はすべてこの中で決める */
export const OMIKUJI_SCENE = { width: 520, height: 640 } as const;
const CLOTH = { x: 136, y: 54, width: 206, height: 503 } as const;

/** 運勢ごとの布と字の色。旗の字は、どの言語でも漢字のまま染める */
export const OMIKUJI_DYE: Readonly<Record<OmikujiLuck, { kanji: string; cloth: string; ink: string }>> = {
	daikichi: { kanji: '大吉', cloth: '#C2371D', ink: '#FFF9EE' },
	kichi: { kanji: '吉', cloth: '#23406E', ink: '#F7F4EA' },
	chukichi: { kanji: '中吉', cloth: '#2F6A50', ink: '#F7F4EA' },
	shokichi: { kanji: '小吉', cloth: '#E0A62C', ink: '#2A1F0E' },
	suekichi: { kanji: '末吉', cloth: '#F6EFDF', ink: '#2A2622' },
	kyo: { kanji: '凶', cloth: '#34353D', ink: '#EDEBE6' },
};

const DIGITS = '〇一二三四五六七八九';
const TEN = '十', HUNDRED = '百';

/** 旗の裾に染める番号（1〜100） */
export function omikujiKanjiNumber(no: number): string {
	const tens = Math.floor(no / 10), ones = no % 10;
	const value = no === 100 ? HUNDRED : `${tens > 1 ? DIGITS[tens] : ''}${tens > 0 ? TEN : ''}${ones > 0 ? DIGITS[ones] : ''}`;
	return `第${value}番`;
}

const TEXTURE_WIDTH = 540, TEXTURE_HEIGHT = 1320;
// 左と上の余白は、竿と横木に通す輪（チチ）の分
const EDGE = 42;
const FONT = '"Shippori Mincho B1", serif';

/** 旗の字の書体を読み込む。読めなくても、端末の明朝で描けるので止めない */
export async function loadOmikujiFont(): Promise<void> {
	const text = Object.values(OMIKUJI_DYE).map(dye => dye.kanji).join('') + DIGITS + TEN + HUNDRED + '第番';
	await window.document.fonts?.load(`800 40px ${FONT}`, text).catch(() => undefined);
}

export function paintOmikujiCloth(luck: OmikujiLuck, no: number): HTMLCanvasElement {
	const canvas = window.document.createElement('canvas');
	canvas.width = TEXTURE_WIDTH;
	canvas.height = TEXTURE_HEIGHT;
	const g = canvas.getContext('2d');
	if (!g) return canvas;
	const { kanji, cloth, ink } = OMIKUJI_DYE[luck];
	const centre = EDGE + (TEXTURE_WIDTH - EDGE) / 2;
	g.fillStyle = cloth;
	g.fillRect(EDGE, EDGE, TEXTURE_WIDTH - EDGE, TEXTURE_HEIGHT - EDGE);
	for (let i = 0; i < 9; i++) g.fillRect(4, EDGE + 26 + i * 148, EDGE, 34);
	for (let i = 0; i < 4; i++) g.fillRect(EDGE + 30 + i * 128, 4, 34, EDGE);
	// 紋は Hatask の旗の印
	g.fillStyle = g.strokeStyle = ink;
	g.lineWidth = 9;
	g.beginPath();
	g.arc(centre, 196, 88, 0, Math.PI * 2);
	g.stroke();
	g.save();
	g.translate(centre - 62, 126);
	g.scale(1.3, 1.3);
	g.fillRect(18, 14, 8, 82);
	g.beginPath();
	g.moveTo(32, 20);
	g.lineTo(84, 43);
	g.lineTo(32, 66);
	g.closePath();
	g.fill();
	g.restore();
	g.textAlign = 'center';
	g.textBaseline = 'middle';
	const letters = [...kanji];
	g.font = `800 ${letters.length === 1 ? 390 : 350}px ${FONT}`;
	letters.forEach((letter, index) => g.fillText(letter, centre, letters.length === 1 ? 640 : 490 + index * 356));
	g.font = `800 46px ${FONT}`;
	g.fillText(omikujiKanjiNumber(no), centre, 1122);
	for (const [y, height] of [[1206, 18], [1236, 10], [1258, 5]]) g.fillRect(EDGE, y, TEXTURE_WIDTH - EDGE, height);
	// 織り目と縫い代
	g.fillStyle = '#000';
	g.globalAlpha = 0.05;
	for (let y = EDGE; y < TEXTURE_HEIGHT; y += 4) g.fillRect(EDGE, y, TEXTURE_WIDTH, 1);
	for (let x = EDGE; x < TEXTURE_WIDTH; x += 4) g.fillRect(x, EDGE, 1, TEXTURE_HEIGHT);
	g.globalAlpha = 0.16;
	g.fillRect(EDGE + 14, EDGE, 2, TEXTURE_HEIGHT);
	g.fillRect(EDGE, EDGE + 14, TEXTURE_WIDTH, 2);
	g.globalAlpha = 1;
	return canvas;
}

const VERTEX = `attribute vec2 a;uniform float t,w;uniform vec4 r;varying vec2 uv;varying float s;
float z(vec2 q){float k=pow(max(q.x-.06,0.),.85)*(.22+.78*q.y*q.y+.25*q.y);return k*(sin(5.2*q.x+2.6*q.y-t*2.5)*.62+sin(9.5*q.x-3.4*q.y-t*3.9)*.22+sin(1.7*q.y-t*1.3)*.3);}
void main(){vec2 q=a;float h=z(q),e=.01;float dx=(z(q+vec2(e,0.))-h)/e,dy=(z(q+vec2(0.,e))-h)/e;s=w*(dx*.55-dy*.16);
vec2 o=vec2(q.x*(1.-w*.07*(1.+sin(t*1.1+q.y*2.))*q.y)+w*h*.05,q.y+w*h*.022-w*.012*q.x*q.y);uv=a;gl_Position=vec4(r.x+o.x*r.z,r.y-o.y*r.w,0.,1.);}`;
const FRAGMENT = `precision mediump float;uniform sampler2D m;uniform float p;varying vec2 uv;varying float s;
void main(){if(uv.y>p)discard;vec4 c=texture2D(m,uv);float l=clamp(s,-1.,1.);vec3 k=c.rgb*(1.+min(l,0.)*.42)+(1.-c.rgb)*max(l,0.)*.13*c.a;
k*=1.-.35*smoothstep(p-.05,p,uv.y)*step(p,.999);gl_FragColor=vec4(k,1.)*c.a;}`;
const COLUMNS = 36, ROWS = 84;

export type OmikujiCloth = {
	paint(texture: HTMLCanvasElement | null): void;
	/** shown は上から何割ほどけたか、wind は風の強さ */
	draw(width: number, height: number, time: number, shown: number, wind: number): void;
	dispose(): void;
};

function makeProgram(gl: WebGLRenderingContext): WebGLProgram | null {
	const program = gl.createProgram();
	if (!program) return null;
	for (const [kind, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
		const shader = gl.createShader(kind);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
		gl.deleteShader(shader);
	}
	gl.bindAttribLocation(program, 0, 'a');
	gl.linkProgram(program);
	return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

/** WebGL が使えない端末では、揺れない平らな布を 2D で描く */
function flatCloth(canvas: HTMLCanvasElement): OmikujiCloth {
	const g = canvas.getContext('2d');
	let texture: HTMLCanvasElement | null = null;
	return {
		paint(next) { texture = next; },
		draw(width, height, _time, shown) {
			if (!g) return;
			canvas.width = width;
			canvas.height = height;
			if (!texture || shown <= 0) return;
			const k = width / OMIKUJI_SCENE.width;
			g.drawImage(texture, 0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT * shown, CLOTH.x * k, CLOTH.y * k, CLOTH.width * k, CLOTH.height * k * shown);
		},
		dispose() { texture = null; },
	};
}

export function createOmikujiCloth(canvas: HTMLCanvasElement): OmikujiCloth {
	const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: true });
	if (!gl) return flatCloth(canvas);
	let picture: HTMLCanvasElement | null = null;
	let uniforms: Record<'t' | 'w' | 'p' | 'r', WebGLUniformLocation | null> | null = null;

	function upload(): void {
		if (gl && picture && uniforms) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
	}

	function prepare(): void {
		if (!gl) return;
		const program = makeProgram(gl);
		if (!program) return;
		gl.useProgram(program);
		const points: number[] = [];
		for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLUMNS; x++) for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) points.push((x + dx) / COLUMNS, (y + dy) / ROWS);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
		uniforms = { t: gl.getUniformLocation(program, 't'), w: gl.getUniformLocation(program, 'w'), p: gl.getUniformLocation(program, 'p'), r: gl.getUniformLocation(program, 'r') };
		const { width, height } = OMIKUJI_SCENE;
		gl.uniform4f(uniforms.r, CLOTH.x / width * 2 - 1, 1 - CLOTH.y / height * 2, CLOTH.width / width * 2, CLOTH.height / height * 2);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.clearColor(0, 0, 0, 0);
		gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
		gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
		for (const [name, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, name, value);
		upload();
	}

	// 画面の裏で描画の資源を失っても、戻ったときに旗が消えたままにならないようにする
	const lost = (event: Event) => { event.preventDefault(); uniforms = null; };
	canvas.addEventListener('webglcontextlost', lost);
	canvas.addEventListener('webglcontextrestored', prepare);
	prepare();
	return {
		paint(next) { picture = next; upload(); },
		draw(width, height, time, shown, wind) {
			if (!uniforms || !width || !height) return;
			if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
			gl.viewport(0, 0, width, height);
			gl.clear(gl.COLOR_BUFFER_BIT);
			if (shown <= 0 || !picture) return;
			gl.uniform1f(uniforms.t, time);
			gl.uniform1f(uniforms.w, wind);
			gl.uniform1f(uniforms.p, shown);
			gl.drawArrays(gl.TRIANGLES, 0, COLUMNS * ROWS * 6);
		},
		dispose() {
			canvas.removeEventListener('webglcontextlost', lost);
			canvas.removeEventListener('webglcontextrestored', prepare);
			uniforms = picture = null;
			gl.getExtension('WEBGL_lose_context')?.loseContext();
		},
	};
}

/** 場面の景色。画面の SVG と、保存する画像の両方で使う */
export const OMIKUJI_LANDSCAPE = {
	hills: 'M0 520 C70 470 120 492 176 462 C236 430 280 474 338 452 C404 426 452 466 520 440 V640 H0Z',
	ground: 'M0 566 C120 552 380 550 520 562 V640 H0Z',
	stone: 'M112 586 L120 556 H160 L168 586Z',
} as const;

export type OmikujiSceneColors = Record<'sky' | 'hills' | 'ground' | 'stone' | 'wood' | 'finial', string>;

/** 揚がった旗の画像（投稿・保存用） */
export async function pictureOmikuji(luck: OmikujiLuck, no: number, colors: OmikujiSceneColors): Promise<Blob> {
	await loadOmikujiFont();
	const scale = 2;
	const width = OMIKUJI_SCENE.width * scale, height = OMIKUJI_SCENE.height * scale;
	const canvas = window.document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const g = canvas.getContext('2d');
	if (!g) throw new Error('Canvas is unavailable');
	g.scale(scale, scale);
	g.fillStyle = colors.sky;
	g.fillRect(0, 0, OMIKUJI_SCENE.width, OMIKUJI_SCENE.height);
	for (const part of ['hills', 'ground', 'stone'] as const) {
		g.fillStyle = colors[part];
		g.fill(new Path2D(OMIKUJI_LANDSCAPE[part]));
	}
	g.fillStyle = colors.wood;
	g.fillRect(134, 34, 12, 526);
	g.fillRect(128, 62, 222, 9);
	g.fillStyle = colors.finial;
	g.beginPath();
	g.arc(140, 31, 9, 0, Math.PI * 2);
	g.fill();
	const clothCanvas = window.document.createElement('canvas');
	const cloth = createOmikujiCloth(clothCanvas);
	try {
		cloth.paint(paintOmikujiCloth(luck, no));
		cloth.draw(width, height, 1.2, 1, 0.6);
		g.drawImage(clothCanvas, 0, 0, OMIKUJI_SCENE.width, OMIKUJI_SCENE.height);
	} finally {
		cloth.dispose();
	}
	return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not write the image')), 'image/png'));
}
