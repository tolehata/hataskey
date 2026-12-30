/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

export type HataTowerPoint = { x: number; y: number };

/** hatakyu はハタキュ、materials はみんなの素材 */
export type HataTowerMode = 'hatakyu' | 'materials';

/** 駒の形。座標は絵の中心が 0 で、絵の長い辺が 1 */
export type HataTowerShape = {
	name: string;
	/** 背景まで塗られた絵。四角い札として扱う */
	card: boolean;
	w: number;
	h: number;
	/** 本体から離れて描かれた飾り（当たり判定を持たない）があるか */
	hasDeco: boolean;
	/** 本体の輪郭 */
	outlines: HataTowerPoint[][];
	/** 本体を分けた、凸な部品 */
	parts: HataTowerPoint[][];
};

/** 積まれた駒。x・y は重心（px。台の上面の中央が 0 で、上が負） */
export type HataTowerPiece = { id: number; shape: string; x: number; y: number; angle: number };

export type HataTowerState = {
	pieces: HataTowerPiece[];
	bag: string[];
	queue: string[];
	nextId: number;
	height: number;
	best: number;
	placed: number;
	fallen: number;
};

/** 動きの 1 コマ。前のコマから変わった駒だけを持つ */
export type HataTowerFrame = {
	t: number;
	moved: [id: number, x: number, y: number, angle: number][];
	removed: number[];
};

export type HataTowerDrop = {
	state: HataTowerState;
	pieceId: number;
	lost: number;
	height: number;
	durationMs: number;
	frames: HataTowerFrame[];
};
