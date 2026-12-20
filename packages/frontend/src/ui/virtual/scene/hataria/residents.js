/*
 * SPDX-FileCopyrightText: Tolehata and hatasaba-project
 * SPDX-License-Identifier: AGPL-3.0-only
 */

import * as THREE from 'three/webgpu';
import { BRASS, CHECK, CLOTH, DENIM, EYE, GLINT, HAIR, HIDE, KNIT, SKIN, garmentMap } from './garment.js';
import { portrait } from './portrait.js';
import { promenadeAt } from './promenade.js';
import { book, satchel, umbrella } from './accessories.js';

const { sin,cos,PI,hypot } = Math;
const tau = 2*PI;
const { smoothstep,lerp,clamp } = THREE.MathUtils;
const V = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);
export const wardrobe = [
	// 肌、アウター、ボトム、インナー、靴、革
	[0xd3a17f,0xb29876,0x414348,0xe1d4bd,0x513b2c,0x5a3924],
	[0xb68162,0x374553,0x817263,0x99a5aa,0x382d24,0x392e2a],
	[0xd4a084,0x733c31,0x423936,0xa9a499,0x332723,0x382e26],
	[0xb88568,0x60665e,0x303740,0xc2bcab,0x4e443d,0x41322b],
];

// 一体のスキンに各断面を縫い合わせる。関節付近は両隣のボーンの影響を滑らかに変える。
function tailor(id, close, reading, collar) {
	const [skin, coat, pants, knit, shoe, leather] = wardrobe[id];
	const fabric = id === 1 || id === 2 ? CHECK : CLOTH;
	function finishOf(color) {
		if (color === skin) return SKIN;
		if (color === coat) return fabric;
		if (color === pants) return DENIM;
		if (color === knit || color === collar) return KNIT;
		if (color === leather || color === shoe || color === 0x735942 || color === 0x292422) return HIDE;
		return BRASS;
	}
	const surface = [];
	let portrait;
	const points=[], shades=[], joints=[], weights=[], triangles=[], normals=[], textile=[];
	const dye = new THREE.Color();
	const bones = [];
	function pivot(x,y,z) {
		const bone = new THREE.Bone();
		bone.position.set(x,y,z);
		bone.anchor = bone.position.clone();
		bone.slot = bones.length;
		bones.push(bone);
		return bone;
	}
	function vertex(x,y,z,tint,k,a,b=a,t=0) {
		points.push(x,y,z);
		const kind = finishOf(tint);
		surface.push(kind);
		// 縫い目と柄は静止姿勢の布に固定する。袖や腕が動いても糸が流れない。
		const scale = kind === SKIN ? 9.24 : kind === KNIT ? 4.86 : kind === HIDE ? 7.6 : 3.41;
		textile.push((z + x * 0.695) * scale, (y + 0.019 * sin(z * 14 + y * 6)) * scale);
		dye.set(tint);
		shades.push(dye.r*k,dye.g*k,dye.b*k);
		joints.push(a.slot,b.slot,0,0);
		weights.push(1-t,t,0,0);
	}
	function join(base, count, rings) {
		for(let j=1;j<rings;j++) for(let i=0;i<count;i++) {
			const a = base+(j-1)*count+i, b = base+(j-1)*count+(i+1)%count;
			triangles.push(a,a+count,b,b,a+count,b+count);
		}
	}
	// 下から上へ。前後、左右の曲率や折れを列ごとに変えて、正円の断面を避ける。
	function shell(rows,n,tint,a,b=a,deform=null) {
		if (!close) n = Math.min(n, Math.max(8, Math.round(n * (reading ? 0.27 : 0.37)) * 2));
		const base = points.length/3;
		for (let j=0;j<rows.length;j++) {
			const [y,cx,cz,depth,width,value=1,w=0] = rows[j];
			for (let i=0;i<n;i++) {
				const theta=tau*i/n;
				const u=cos(theta),v=sin(theta);
				const p={x:cx+depth*u,y,z:cz+width*v,tint,k:value,w};
				deform?.(p,theta,j,u,v);
				vertex(p.x,p.y,p.z,p.tint,p.k,p.anchor??a,b,p.w);
			}
		}
		join(base,n,rows.length);
	}
	function seam(knots,r,tint,bone,n=6) {
		if (!close) n = Math.min(n, reading ? 3 : 4);
		const start=points.length/3;
		const tangent=V(), right=V(), up=V();
		const path=knots.map(k=>V(...k));
		for(let j=0;j<path.length;j++) {
			tangent.subVectors(path[Math.min(path.length-1,j+1)],path[Math.max(0,j-1)]).normalize();
			if (j===0) up.set(0,Math.abs(tangent.y)>0.85?0:1,Math.abs(tangent.y)>0.85?1:0);
			right.crossVectors(up,tangent).normalize();
			up.crossVectors(tangent,right).normalize();
			for(let i=0;i<n;i++) {
				const u=cos(tau*i/n)*(knots[j][3]??r), v=-sin(tau*i/n)*(knots[j][3]??r);
				const p = path[j];
				vertex(p.x+right.x*u+up.x*v,p.y+right.y*u+up.y*v,p.z+right.z*u+up.z*v,tint,1,bone);
			}
		}
		join(start,n,path.length);
	}
	// 裁ち端のある布や革。手前から奥まで同じ面に縫い合わせる。
	function strip(cols,rows,point,tint,bone) {
		const base=points.length/3;
		for(let j=0;j<=rows;j++) for(let i=0;i<=cols;i++) {
			const [x,y,z,k=1]=point(i/cols,j/rows);
			vertex(x,y,z,tint,k,bone);
			if(i===cols||j===rows) continue;
			const a=base+j*(cols+1)+i, b=a+cols+1;
			triangles.push(a,b,a+1,a+1,b,b+1);
		}
	}
	function stud(center,ax,ay,az,color,bone) {
		const [x,y,z]=center;
		shell(Array.from({length:7},(_,i)=>{
			const t = PI*(i/6-0.5);
			return [y+ay*sin(t),x,z,ax*cos(t),az*cos(t),0.85+0.17*sin(t)];
		}),9,color,bone);
	}
	function insert(g,x,y,z,bone,tilt=0,tail,blink,gaze) {
		const base=points.length/3;
		const {position:p,color:c,normal:n}=g.attributes;
		if (g.userData.eyes) {
			const { headEnd, hairStart } = g.userData.eyes;
			portrait = { start: base, details: base + headEnd, hairStart: base + hairStart };
		}
		const o=V(),m=new THREE.Matrix4().makeRotationZ(tilt);
		for(let j=0;j<p.count;j++) {
			o.fromBufferAttribute(p,j).applyMatrix4(m);
			const mix=tail?smoothstep(-o.x,0.094,0.159)*smoothstep(-o.y,-0.023,0.151):0;
			const eyes=g.userData.eyes;
			const lid=eyes?.lids.some(([first,end])=>j>=first && j<end);
			const iris=lid && eyes.focus.some(([first,end])=>j>=first && j<end);
			if (iris) {
				// 目頭と目尻は動かさず、虹彩と反射だけを先に動かす。まばたきは両ボーンで共有する。
				const focus=(1-smoothstep(Math.abs(Math.abs(o.z)-eyes.z),0.0053,0.0129))
					*(1-smoothstep(Math.abs(o.y-eyes.y),0.0024,0.0048));
				vertex(o.x+x,o.y+y,o.z+z,dye.fromBufferAttribute(c,j),1,blink,gaze,focus);
			} else {
				const influence=lid?1-smoothstep(Math.abs(o.y-eyes.y),0.0036,0.0085):mix;
				vertex(o.x+x,o.y+y,o.z+z,dye.fromBufferAttribute(c,j),1,bone,lid?blink:(tail??bone),influence);
			}
			// 布・肌・角膜・反射点・髪を一枚のスキンのまま描き分ける。
			const hair = eyes && j >= eyes.hairStart;
			surface[base+j] = eyes ? (hair ? HAIR : iris ? (c.getX(j) > 0.72 ? GLINT : EYE) : SKIN) : HIDE;
			const strand = hair ? 2 * (j - eyes.hairStart) : -1;
			textile[2*(base+j)] = hair ? (eyes.hairUV[strand] ?? o.z * 9.6 + o.x * 8.7) : (o.z + o.x * 0.52) * 8.25;
			textile[2*(base+j)+1] = hair ? (eyes.hairUV[strand+1] ?? o.y * 2.11) : o.y * 8.25;
			o.fromBufferAttribute(n,j).transformDirection(m);
			normals.push([base+j,o.x,o.y,o.z]);
		}
		if (g.index) for(const id of g.index.array) triangles.push(base+id);
		else for (let j=0;j<p.count;j++) triangles.push(base+j);
		g.dispose();
	}
	function finish() {
		const g=new THREE.BufferGeometry();
		g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
		g.setAttribute('color',new THREE.Float32BufferAttribute(shades,3));
		g.setAttribute('uv',new THREE.Float32BufferAttribute(textile,2));
		g.setAttribute('aSurface',new THREE.Float32BufferAttribute(surface,1));
		g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(joints,4));
		g.setAttribute('skinWeight',new THREE.Float32BufferAttribute(weights,4));
		g.setIndex(triangles);
		g.computeVertexNormals();
		for (const [i,x,y,z] of normals) g.attributes.normal.setXYZ(i,x,y,z);
		g.userData.portrait = portrait;
		g.computeBoundingBox();
		g.boundingSphere=new THREE.Sphere(V(0,0.91,0),1.29);
		return g;
	}
	return {pivot,shell,seam,strip,stud,insert,finish,bones};
}

function design(i, reading, close) {
	const [skin,coat,pants,knit,shoe,leather]=wardrobe[i];
	const collarTint=[0x67493c,0x324251,0xd7c7b1,0x373439][i];
	const {pivot,shell,seam,strip,stud,insert,finish,bones}=tailor(i,close,reading,collarTint);
	const female = i%2===0;
	const long = i===0 || i===2;
	const hem = [0.712,0.841,0.732,0.829][i];
	const shoulder = female ? 0.163 : 0.189;
	const pelvis=pivot(0,0.913,0), back=pivot(0,0.977,0);
	const head=pivot(0.036,1.557,0), hair=pivot(-0.067,1.531,0);
	const bag=pivot(-0.081,0.895,0.196);
	const hip = [], shin=[], boots=[], sleeves=[], wrists=[];
	const bell = a=>Math.exp(-a*a);
	const folds=(a,y,rate)=>sin(a*7+sin(y*rate+a*3))*0.48+cos(13*a-5*y)*0.23+sin(a*18+3*y)*0.09;
	// ベルトから扇状に広がる裾、袖ぐりから胸へ入る斜めの皺、肩の張りを別々に取る。
	const pleat = (p,a,j,u,v) => {
		const waist = bell((p.y-1.043)/0.134);
		const skirt = 1-smoothstep(p.y,hem+0.03,1.01);
		const tension = (p.y-1.2)*16+v*2.7+0.37*sin(a*3);
		const wrinkle = folds(a,p.y,7.8);
		const arc = sin(a*11+v*1.28+4*skirt);
		const press = bell((p.y-(1.069+0.036*v+0.021*u))/0.015);
		const pinch = bell((p.y-(1.12+0.024*v-0.027*u))/0.026);
		const drape = wrinkle*0.0067+skirt*(arc*0.008+sin(a*4+1)*0.0062);
		const bend = drape+waist*(0.007*pinch-0.006*press)+0.0049*sin(tension)*bell((p.y-1.25)/0.16);
		const shoulderSlope=smoothstep(p.y,1.337,1.423);
		p.x+=u*bend; p.z+=v*bend;
		p.y+=sin(3*a)*0.0028*(1+skirt*1.4)-shoulderSlope*v*v*0.008;
		p.k*=(1+wrinkle*0.079+arc*skirt*0.057-0.167*press+0.075*pinch)*(0.86+0.14*Math.abs(u));
		p.k*=1-0.165*bell((p.y-1.294)/0.117)*Math.abs(v)**6;
		if (i !== 3 && u > 0.53) {
			const inner = 1 - smoothstep(Math.abs(p.z),0.02,0.108);
			const under = smoothstep(p.y,i === 1 ? 1.018 : 1.102,1.2) * inner;
			p.x -= 0.011 * under;
			p.k *= 1 - 0.34 * under;
		}
	};
	const betweenRows = rows=>rows.flatMap((r,k)=>{
		const end=rows[k+1];
		if(!end||end[0]-r[0]<0.034) return [r];
		const n=Math.ceil((end[0]-r[0])/0.025);
		return Array.from({length:n},(_,j)=>r.map((v,index)=>lerp(v,end[index],j/n)));
	});
	// 合わせ目、ウエストと胸郭。コートの前裾は脚の動きをわずかに拾う。
	const drop=pivot(-0.006,0.91,0), train=pivot(-0.006,0.91,0);
	const drape=[
		[hem+0.066,0,0,0.054,0.121,0.12],[hem+0.027,0,0,0.144,0.176,0.32],[hem,0,0,0.161,0.197,0.63],
		[hem+0.013,0,0,0.161,0.198,0.93],[lerp(hem,0.9,0.39),-0.009,0,0.157,0.196,0.91],
		[lerp(hem,0.9,0.78),-0.009,0,0.162,0.194,0.96],[0.91,-0.004,0,0.151,0.189,0.92],
		[0.971,-0.003,0,0.128,0.164,0.85],[1.016,0,0,0.126,0.16,0.83],
		[1.046,0,0,0.122,0.158,0.77],[1.059,0,0,0.129,0.164,0.99],
		[1.105,-0.003,0,0.12,0.159,0.97],[1.145,-0.006,0,0.126,0.165,0.86],
		[1.216,0.002,0,0.14,0.181,0.96],[1.26,0.007,0,0.146,0.178,1.04],
		[1.32,0.004,0,0.133,shoulder+0.004,0.95],[1.363,-0.003,0,0.12,shoulder+0.002,1],
		[1.394,-0.006,0,0.107,shoulder-0.011,1.018],[1.417,-0.004,0,0.095,shoulder-0.037,1.04],[1.44,0.004,0,0.086,0.101,0.86],
		[1.457,0.002,0,0.068,0.072,0.7],[1.451,0.003,0,0.024,0.027,0.58],
	];
	for(const row of drape) {
		row[4]*=female ? 0.972 : 1.057;
		row[3]*=female ? 0.961 : 1.034;
		row[6] = smoothstep(row[0],hem-0.045,1.035);
	}
	shell(betweenRows(drape),48,coat,drop,back,(p,a,j,u,v)=>{
		pleat(p,a,j,u,v);
		if(p.y<0.973) {
			const fullness=1-smoothstep(p.y,hem+0.031,0.939);
			p.x*=1.026+0.057*fullness*Math.abs(u);
			p.y-=fullness*(0.007+0.017*v*v);
			p.z*=1+0.012*fullness;
			p.k*=1-0.073*fullness;
			p.anchor=u>0 ? drop : train;
			p.w=1-(1-p.w)*smoothstep(Math.abs(u),0.078,0.934);
			p.k*=1+0.08*sin(a*23.2+p.y*3);
		}
	});
	// 首は耳の下から鎖骨へ広がり、顎下を陰にする。襟元だけ体幹に残す。
	const baseNeck=female?0.96:1.074;
	shell([[1.398,0.004,0,0.078,0.096,0.57,0],[1.424,0.013,0,0.065,0.076,0.77,0.07],
		[1.446,0.018,0,0.056,0.061,0.86,0.18],[1.478,0.023,0,0.052,0.05,0.93,0.39],
		[1.505,0.026,0,0.051,0.048,0.91,0.64],[1.526,0.027,0,0.054,0.052,0.83,0.79],
		[1.55,0.029,0,0.056,0.053,0.81,0.93],[1.582,0.035,0,0.042,0.049,0.69,1]],
		24,skin,back,head,(p,a,j,u,v)=>{
			const ridge=bell((Math.abs(v)-0.57-(p.y-1.43)*2.21)/0.125);
			p.z*=baseNeck;
			p.x+=0.0029*ridge*smoothstep(u,-0.28,0.69);
			// 襟元と顎の奥へ回り込むにつれて首筋を暗くする。
			p.k*=0.82+0.064*ridge-0.28*smoothstep(u,-0.39,0.79)*smoothstep(p.y,1.429,1.486);
		});
	const face=portrait(i,skin,close);
	const blink=pivot(0.036,1.557+face.userData.eyes.y-0.0012,0);
	const gaze=pivot(blink.anchor.x,blink.anchor.y,0);
	insert(face,0.036,1.557,0,head,0,hair,blink,gaze);
	// 身頃と同じ断面からラペル、前立て、ボタン、ベルトの奥行きを取る。
	// 胸元の裏へ肩紐が消えたり、別の体型で飾りが浮くのを避ける。
	function chest(y, z, backSide = false) {
		let j = 4;
		while (j < drape.length - 2 && y > drape[j][0]) j++;
		const a = drape[j - 1], b = drape[j];
		const f = clamp((y - a[0]) / (b[0] - a[0]), 0, 1);
		const width = lerp(a[4], b[4], f);
		const depth = lerp(a[3], b[3], f);
		const x = Math.sqrt(Math.max(0.045, 1 - (z / width) ** 2)) * depth;
		return lerp(a[1], b[1], f) + (backSide ? -x : x);
	}
	const field = i === 3;
	// 前身頃の下のニットは別の布。素材番号を格子から畝まで補間すると、間に革や金属が出る。
	// ラペルの縫い代に両端を差し込み、襟の影と縦方向のゆるみを残す。
	if (!field) {
		const inset = [
			[i === 1 ? 1.048 : 1.115, 0.003], [i === 1 ? 1.13 : 1.174, 0.018],
			[i === 1 ? 1.193 : 1.229, 0.032], [1.272,0.045], [1.311,0.061], [1.345,0.067],
			[1.38,0.072], [1.407,0.075], [1.432,0.069], [1.448,0.052],
		];
		strip(close ? 10 : 6,inset.length-1,(u,v)=>{
			const [y,w]=inset[Math.round(v*(inset.length-1))];
			const t=2*u-1, z=t*w;
			const crease=sin(z*141+y*8)*0.54+sin(z*64-y*5)*0.45;
			const shadow=smoothstep(Math.abs(t),0.52,1)+smoothstep(y,1.36,1.43);
			return [chest(y,z)+0.008+0.0018*crease, y, z, 0.94+0.081*crease-0.276*shadow];
		},knit,back);
	}
	if (i === 1) {
		// シャツの台襟と左右の剣先。ネックラインから下は身頃に沿う。
		shell([[1.373,0.017,0,0.089,0.09,0.71],[1.41,0.017,0,0.089,0.082,0.86],
			[1.445,0.021,0,0.079,0.072,1],[1.46,0.02,0,0.074,0.069,0.84],
			[1.462,0.022,0,0.061,0.063,0.92],[1.458,0.022,0,0.054,0.05,0.48]],32,knit,back,back,
		(p,a,j,u,v)=>{ p.y -= Math.max(0,u)*0.008+0.003*sin(a); p.k*=0.93+0.074*sin(a*8); });
		for (const side of [-1,1]) {
			const collar = (u,v) => {
				const z = side * lerp(0.004 + u*0.068,0.057 + u*0.002,v);
				const y = lerp(1.452+u*0.004,1.334+0.004*u,v);
				const x = Math.max(chest(y,z)+0.018, lerp(0.108-0.033*u*u, chest(y,z)+0.022, smoothstep(v,0,0.51)));
				return [x + 0.003*sin(u*PI) + 0.003*sin(v*PI), y, z, 0.87+0.26*sin(u*PI)+0.06*v];
			};
			strip(5,7,collar,knit,back);
			seam(Array.from({length:8},(_,j)=>collar(0,j/7).slice(0,3)),0.00172,knit,back,4);
		}
		for (const y of [1.186,1.266,1.344]) stud([chest(y,0)+0.012,y,0],0.0041,0.0048,0.0048,0xddd7bd,back);
	} else if (field) {
		// 立ち襟、折りたたんだフードとフロントジップ。
		shell([[1.355,-0.012,0,0.142,0.143,0.69],[1.394,-0.043,0,0.163,0.149,0.89],
			[1.418,-0.049,0,0.158,0.147,0.831],[1.428,-0.054,0,0.151,0.143,1.03],
			[1.439,-0.042,0,0.146,0.138,0.98],[1.453,-0.033,0,0.138,0.127,1.12],[1.458,-0.034,0,0.133,0.121,1.07],
			[1.454,0,0,0.09,0.091,0.39]], 34,coat,back,back,(p,a,j,u,v)=>{
			p.y+=Math.min(u,0)*0.108 + 0.016*Math.abs(v) + 0.005*sin(5*a+j*0.3)-0.02*Math.max(u,0);
			p.z += v * 0.007 * sin(4*a+1.91*j);
			p.x+=0.005*cos(5*a+j)+0.014*Math.max(0,u);
			p.k*=0.91+0.09*sin(7*a);
		});
		shell([[1.375,0.01,0,0.114,0.1,0.57],[1.412,0.017,0,0.09,0.083,0.89],
			[1.447,0.01,0,0.091,0.084,1],[1.454,0.012,0,0.092,0.082,0.81],
			[1.461,0.013,0,0.091,0.083,1.03],[1.462,0.015,0,0.074,0.069,0.52]],32,collarTint,back,back,
		(p,a,j,u)=>{p.y-=0.022*Math.max(u,0); p.x+=0.0024*sin(3*a+j);});
	} else {
		shell([[1.36,0.011,0,0.103,0.109,0.66],[1.398,0.017,0,0.126,0.127,0.92],[1.413,0.014,0,0.137,0.132,1.12],
			[1.421,0.012,0,0.124,0.123,0.67],[1.426,0.014,0,0.12,0.121,0.85],[1.44,0.021,0,0.109,0.123,0.97],
			[1.454,0.02,0,0.111,0.119,1.12],[1.461,0.019,0,0.098,0.106,0.61],[1.468,0.026,0,0.099,0.109,0.98],
			[1.484,0.025,0,0.082,0.099,0.94],[1.49,0.027,0,0.056,0.067,0.86]],
			40,collarTint,back,back,(p,a,j,u,v)=>{
				const roll=sin(a*3+p.y*12+0.21*j);
				p.y+=0.008*roll-0.021*u-0.008*u*u+v*(i===2?0.025:-0.007);
				p.z*=0.88+0.047*roll;
				p.x+=0.004*sin(5*a-0.23*j)-0.003;
				p.k*=0.98+0.061*sin(13*a+0.26*j)-0.16*bell((p.y-1.426)/0.009);
			});
	}
	const placket = (u,v) => {
		const y = lerp(0.919,field?1.396:i===1?1.047:1.119,v);
		const z = (u-0.5)*(field?0.028:0.021)+(field?0:-0.016);
		return [chest(y,z)+0.008+0.002*sin(u*PI),y,z,0.69+0.24*u];
	};
	strip(3,13,placket,field?collarTint:coat,back);
	if (field) {
		seam(Array.from({length:14},(_,j)=>placket(0.5,j/13).slice(0,3)),0.0022,0xb29e79,back,4);
		stud([chest(1.329,0)+0.012,1.329,0],0.004,0.016,0.005,0x9d8964,back);
	}
	// ラペル、二列のボタン、細いベルトとポケットの玉縁。
	if(long){
		shell([[1.011,0,0,0.128,0.163,0.54],[1.016,0,0,0.133,0.169,0.92],[1.049,0,0,0.134,0.171,0.96],
			[1.051,0,0,0.131,0.163,0.7]],36,coat,back,back,(p,a)=>{p.y-=0.019*cos(a-0.47);});
		// 平たい革のループと角を丸めた真鍮のバックル。
		strip(3,4,(u,v)=>{
			const z=0.018+u*0.061;
			return [0.138-z*z*2.4,0.996+v*0.033,z,0.74+0.19*sin(PI*v)];
		},leather,back);
		const clasp=[];
		for(let k=0;k<=20;k++){
			const a=tau*k/20;
			const rounded=v=>Math.sign(v)*Math.abs(v)**0.48;
			const z=0.044+rounded(cos(a))*0.024;
			clasp.push([0.142-z*z*2.4,1.013+rounded(sin(a))*0.018,z]);
		}
		seam(clasp,0.0024,0xb6915f,back,6);
		seam([[0.142,1.013,0.021],[0.14,1.013,0.047]],0.0019,0xb6915f,back,5);
	}
	for(const side of [-1,1]) {
		const z=side*shoulder;
		// 上衿とラペル、ふくらみのある外ポケット。
		if (!field) {
			const lapel = [[1.114,0.003,0.007],[1.174,0.017,0.025],[1.229,0.031,0.049],
				[1.27,0.046,0.058],[1.309,0.057,0.063],[1.331,0.063,0.059],
				[1.342,0.068,0.029],[1.354,0.071,0.056],[1.392,0.082,0.041],[1.422,0.083,0.024]];
			function foldLine(u,v) {
				const [h,center,w]=lapel[Math.round(v*(lapel.length-1))];
				const y=h+0.013*u*sin(PI*v)-(i===1 ? 0.071*(1-v)**2 : 0.035*smoothstep(h,1.323,1.422));
				const z=side*(center+w*(u-0.19));
				return [chest(y,z)+0.012+0.008*sin(PI*u)+0.004*(1-u),y,z,0.59+0.46*sin(PI*u)+0.29*(1-u)];
			}
			strip(4,lapel.length-1,foldLine,coat,back);
			seam(lapel.map((_,j)=>foldLine(0,j/(lapel.length-1)).slice(0,3)),0.00184,coat,back,4);
			if (close) {
				// 返り線のきわ。裏へ折り返す厚みと縁のステッチ。
				strip(1,lapel.length-1,(u,v)=>{
					const [x,y,z]=foldLine(1,v);
					return [x-u*0.019,y-0.0017*u,z+0.0012*side*u,0.42-0.21*u];
				},coat,back);
				seam(lapel.map((_,j)=>{
					const [x,y,z]=foldLine(0.9,j/(lapel.length-1));
					return [x+0.0008,y,z];
				}),0.00063,coat,back,3);
			}
			if (i !== 1 || side > 0) for (const y of (i===1 ? [0.942,1.029] : [0.941,1.097,1.181])) {
				const z = side * (i===1 ? 0.014 : 0.058);
				stud([chest(y,z)+0.011,y,z],0.005,0.009,0.009,leather,back);
			}
		}
		if (field || (i === 1 && side > 0)) {
			strip(6,4,(u,v)=>{
				const z=side*(0.056+u*0.097), y=1.253+0.011*u-(field?0.037:0.014)*v;
				return [chest(y,z)+0.012+0.004*sin(PI*v),y,z,0.64+0.37*sin(v*PI)];
			},coat,back);
		}
		seam([[0.046,0.868,0.203*side],[0.082,0.92,0.168*side],[0.101,0.946,0.147*side]],0.0058,leather,back);
		const leg=side*0.085;
		const thigh=pivot(0,0.911,leg), calf=pivot(0,0.48,leg), foot=pivot(0,0.081,leg);
		hip.push(thigh); shin.push(calf); boots.push(foot);
		const lower = [
			[0.089,0,0.066,0.055,0.54],[0.099,0.004,0.071,0.061,0.81],[0.12,-0.004,0.07,0.056,0.85],
			[0.137,0.006,0.076,0.064,1],[0.153,-0.002,0.062,0.058,0.91],[0.181,0,0.066,0.056,0.94],
			[0.248,-0.011,0.066,0.061,0.91],[0.31,-0.013,0.073,0.065,1],[0.396,-0.004,0.067,0.061,0.93],
			[0.451,0.004,0.069,0.064,0.91],[0.475,0,0.07,0.063,0.86],[0.492,-0.001,0.071,0.058,0.94],
			[0.52,0,0.072,0.061,0.91],[0.555,0,0.072,0.066,0.93],[0.624,-0.008,0.087,0.071,0.96],
			[0.736,-0.018,0.093,0.081,0.91],[0.886,-0.012,0.086,0.077,0.77],[0.949,0,0.074,0.06,0.6],
		];
		shell(lower.map(([y,x,d,w,k])=>[y,x,leg,d,w,k,smoothstep(y,0.416,0.535)]),20,pants,calf,thigh,(p,a,j,u,v)=>{
			const f=folds(a,p.y,21), k=sin(p.y*81+a*2);
			if (p.y>hem-0.063) {
				const cover=smoothstep(p.y,hem-0.063,hem+0.012);
				p.x*=1-cover*0.24; p.z=leg+(p.z-leg)*(1-cover*0.19);
			}
			p.y+=0.009*k; p.x+=u*0.007*f;p.z+=v*0.006*f; p.k*=1+0.044*k+0.16*f;
		});
		// 靴底、コバ、甲、履き口と紐は足首を共通軸にする。
		shell([[0.002,0.056,leg,0.108,0.042,0.57],[0.005,0.056,leg,0.123,0.052,0.66],
			[0.022,0.056,leg,0.125,0.053,1.06],[0.026,0.056,leg,0.124,0.052,0.87],
			[0.034,0.057,leg,0.121,0.049,0.86],[0.06,0.056,leg,0.117,0.049,1.08],[0.072,0.032,leg,0.091,0.048,1.03],
			[0.103,0.008,leg,0.063,0.047,0.94],[0.141,0,leg,0.056,0.047,0.92]],24,shoe,foot,foot,(p,a,j,u)=>{
				if(j<4)p.tint=j===2?0x735942:0x292422;
				if(j<6)p.y+=0.011*Math.max(u,0)**6;
				p.z+=(p.z-leg)*0.21*u;
			});
		for(let j=0;j<4;j++){
			const x=0.064+j*0.013,y=0.106-j*0.008;
			seam([[x-0.01,y-0.011,leg-0.033],[x,y,leg],[x+0.004,y-0.012,leg+0.033]],0.0025,leather,foot,5);
		}
		const upper=pivot(0,1.37,z), fore=pivot(0,1.075,z);
		sleeves.push(upper); wrists.push(fore);
		const arm = [[0.844,0.027,0.51],[0.838,0.054,0.84],[0.843,0.061,0.95],[0.88,0.061,0.88],[0.883,0.058,0.75],[0.89,0.062,0.96],
			[0.955,0.064,0.96],[1.015,0.068,0.93],[1.04,0.064,0.82],[1.067,0.07,0.89],[1.093,0.066,0.83],
			[1.12,0.073,0.98],[1.182,0.074,0.92],[1.267,0.076,1.03],[1.313,0.074,0.95],[1.343,0.072,0.987],[1.368,0.066,0.99],[1.389,0.053,1],[1.405,0.034,1.01],[1.413,0.009,0.99]];
		shell(betweenRows(arm.map(([y,r,k])=>[y,0,z,r,r*0.87,k,smoothstep(y,1.013,1.134)])),24,coat,fore,upper,(p,a,j,u,v)=>{
			const cap=smoothstep(p.y,1.313,1.431);
			const elbow=bell((p.y-1.069)/0.083);
			const wrist=bell((p.y-0.89)/0.072);
			const fold=sin((p.y-1.05)*94+1.83*u+1.24*v);
			const tuck=bell((p.y-1.069-u*0.014+v*0.019)/0.009);
			const ripple=folds(a,p.y,16)*0.0044+(0.0068*elbow+0.0047*wrist)*fold-0.0043*tuck;
			p.x+=u*ripple-0.005*cap;
			p.z+=v*ripple-side*0.049*cap;
			p.y+=0.0031*sin(a*2+p.y*20)-0.015*cap*Math.max(0,v*side);
			p.k*=(0.91+0.062*Math.abs(u)+ripple*11-0.16*tuck)*(1-0.23*Math.max(0,-side*v));
		});
		shell([[0.807,0,z,0.026,0.024,0.55],[0.81,0,z,0.039,0.036,0.84],[0.82,0,z,0.041,0.038,1],[0.845,0,z,0.042,0.041,0.64],[0.858,0,z,0.041,0.039,0.66]],
			24,collarTint,fore,fore,(p,a)=>{ p.k*=0.89+0.16*sin(9*a); });
		stud([0.004,0.858,z+side*0.052],0.009,0.009,0.004,leather,fore);
		// 手首から母指球、指の付け根まで一続きの面。手の甲は丸く、掌側を浅く窪ませる。
		const handScale=female?0.96:1.08;
		shell([[0.716,-0.004,z,0.017,0.007,0.67],[0.727,-0.002,z,0.031,0.011,0.78],
			[0.737,0,z,0.036,0.016,0.98],[0.751,0.001,z,0.038,0.019,1.04],
			[0.771,0.002,z,0.036,0.021,1],[0.793,0.002,z,0.031,0.019,0.94],
			[0.811,0,z,0.027,0.021,0.74],[0.823,0,z,0.029,0.022,0.56],[0.864,0,z,0.033,0.025,0.53]],
			18,skin,fore,fore,(p,a,j,u,v)=>{
				const palm=Math.max(-side*v,0);
				const pad=bell((p.y-0.769)/0.023)*Math.max(u,0.15);
				p.x*=handScale; p.z+=side*(0.0032*palm-0.009*pad);
				p.y-=0.008*Math.max(-u,0)*bell((p.y-0.731)/0.015);
				p.k*=1-0.12*palm+0.033*sin(a*9);
			});
		for(let f=0;f<4;f++) {
			const x=(0.0257-0.017*f)*handScale;
			const base=0.738+0.0018*f;
			const len=[0.065,0.072,0.067,0.054][f]*handScale;
			const r=[0.00865,0.0088,0.00805,0.0072][f]*handScale;
			const curl=side>0||reading?1:0.74;
			const digit=(u,v,w)=>[x+(f-1)*u*0.0011,base-len*(u+(1-curl)*v),z-side*len*v*curl,r*w];
			seam([digit(-0.13,-0.061,1.15),digit(0.12,-0.038,1.05),digit(0.35,0,0.94),
				digit(0.43,0.062,1.04),digit(0.49,0.183,0.91),digit(0.545,0.358,0.84),
				digit(0.53,0.458,0.86),digit(0.436,0.574,0.74),digit(0.376,0.612,0.54),
				digit(0.332,0.628,0.06)],r,skin,fore,8);
		}
		seam([[0.017,0.788,z,0.016],[0.026,0.773,z-0.009*side,0.017],
			[0.036,0.759,z-0.022*side,0.013],[0.037,0.747,z-0.031*side,0.0111],
			[0.031,0.733,z-0.036*side,0.0101],[0.025,0.725,z-0.038*side,0.0087],
			[0.021,0.721,z-0.038*side,0.005],[0.019,0.719,z-0.038*side,0.0006]],0.012,skin,fore,9);
	}
	if (!reading && (i === 0 || i === 2)) {
		insert(satchel(i),-0.081,0.895,0.196,bag,0.11);
		// 吊り革の裏と端を暗くする。肩を越えて金具の位置へ戻る一本の帯。
		const belt=[[-0.171,0.957,0.181],[-0.157,1.018,0.148],[-0.146,1.097,0.112],
			[-0.147,1.196,0.075],[-0.149,1.282,0.01],[-0.142,1.326,-0.043],
			[-0.095,1.374,-0.093],[-0.057,1.395,-0.122],[-0.012,1.406,-0.135],
			[0.03,1.404,-0.131],[0.07,1.384,-0.119],[0.117,1.347,-0.089],
			[0.152,1.29,-0.048],[0.161,1.253,-0.022],[0.165,1.205,0.023],
			[0.153,1.154,0.069],[0.132,1.096,0.107],[0.104,1.026,0.153],[0.052,0.962,0.197],[0.025,0.948,0.202]];
		const strap=(u,v)=>{
			const [x,y,z]=belt[Math.round(v*(belt.length-1))];
			const side=u-0.5;
			const twist=smoothstep(v,0.69,1);
			const sz = z + 0.027*side*(1-0.86*twist);
			const sy = y + side*(0.031*bell((v-0.436)/0.109)-0.007);
			const body = chest(sy,sz,v < 0.47);
			const strapX = v < 0.35 ? Math.min(x,body-0.009) : v > 0.515 && v < 0.95 ? Math.max(x,body+0.024) : x;
			return [strapX-0.019*side*twist+0.0014*sin(PI*u),sy,sz,0.64+0.42*sin(PI*u)];
		};
		strip(4,belt.length-1,strap,leather,back);
		for(const edge of [0,1]) seam(belt.map((_,j)=>strap(edge,j/(belt.length-1)).slice(0,3)),0.00145,leather,back,4);
		for(const j of [13,14]) {
			seam([strap(0,j/19).slice(0,3),strap(1,j/19).slice(0,3)],0.0022,0xad885d,back,6);
		}
	} else if (reading) insert(book(i),0.324,1.181,0,back,0.47);
	return {g:finish(),bones,head,hair,blink,gaze,pelvis,back,drop,train,bag,hip,shin,boots,sleeves,wrists};
}

// 踵から入り、足裏を置き、前足部を軸に抜く。歩幅は時間ではなく床の移動距離で決まる。
function step(u,stride) {
	const contact=0.591;
	const half=stride*contact*0.5;
	if(u<contact) {
		const angle=0.181*(1-smoothstep(u,0,0.081))-0.49*smoothstep(u,0.425,contact);
		const pivot=angle>0 ? 0.061 : -0.15;
		return [half-stride*u+pivot*(cos(angle)-1)-0.081*sin(angle),
			0.081*cos(angle)+pivot*sin(angle),angle];
	}
	const f=(u-contact)/(1-contact);
	const angle=-0.49-0.26*sin(PI*clamp(f*2.56,0,1))+0.671*smoothstep(f,0.18,0.921);
	const x=lerp(-half+0.055,half-0.016,smoothstep(f,0.04,0.95))-0.053*sin(tau*f);
	const y=lerp(0.142,0.091,f)+0.038*sin(PI*f)+0.006*sin(tau*f);
	return [x,y,angle];
}

function rig(i,mat,reading,items,close=false) {
	const d=design(i,reading,close);
	const root=new THREE.Group();
	const mesh=new THREE.SkinnedMesh(d.g,mat);
	mesh.add(...d.bones);
	const skel=new THREE.Skeleton(d.bones);
	mesh.bind(skel);
	mesh.receiveShadow=true;
	mesh.boundingSphere=d.g.boundingSphere.clone();
	mesh.name='HATARIA resident '+i;
	root.add(mesh);
	const grip=V();
	const ball=[V(),V()];
	const pos=V(),dir=V();
	let canopy;
	function pose(t,distance,lead,wet,pathScale=0,visit=null) {
		// 園路では半歩先を見る。2πを跨ぐ折り返しでも頭と肩の角度が連続する。
		const travel=pathScale*distance;
		const center=pathScale && !visit ? promenadeAt(travel) : null;
		const turn=visit?.look ?? (center ? sin(promenadeAt(travel+0.45).heading-center.heading) : 0);
		const stride=1.127+0.072*(i%2);
		const phase=visit?.beat ?? (reading ? 0 : distance*tau/stride), f=phase/tau;
		const motion=visit?.motion ?? 1, rest=visit?.rest ?? 0;
		const breath=0.0027*sin(t*1.581+i*1.64);
		const gaze=rest*(0.336*sin(t*0.511+1.2*i)+0.141*sin(0.79*t+i));
		const lift=reading ? 0.002*sin(1.84*t+i) : -0.018*cos((f-0.027)*2*tau)*motion+rest*breath;
		const base=0.904+lift;
		const shift=reading ? 0.021 : -0.026*sin(phase-0.27)*motion+rest*0.038*sin(t*0.618+i);
		const twist=reading ? 0 : sin(phase+1.51)*0.091*motion+turn*0.135+gaze*0.24;
		const bend=reading ? -0.083 : -0.042+0.015*sin(phase*2)*motion+rest*(0.023+breath*4);
		const roll=reading ? 0 : -0.026*sin(phase)*motion-0.078*turn+rest*shift*0.53;
		d.pelvis.position.set(0,base,shift);
		d.back.position.set(0,base+0.066,shift);
		d.back.rotation.set(roll,twist,bend,'YZX');
		d.drop.position.set(-0.006,base,shift);
		d.drop.rotation.set(roll*0.73,-twist*0.71,reading?0:0.062*sin(phase+1.2)*motion,'YZX');
		d.bag.position.copy(d.bag.anchor).sub(d.back.anchor).applyQuaternion(d.back.quaternion).add(d.back.position);
		d.bag.position.y+=0.013*sin(phase*2-0.76)*motion;
		d.bag.rotation.set(roll,twist,bend+0.087*sin(phase-0.6)*motion,'YZX');
		// 犬が見上げる少し前から視線を落とし、目線を戻してから顔を上げる。
		const checkDog=time=>lead?smoothstep(sin(time*0.69-0.315),0.18,0.889):0;
		const glance=checkDog(t);
		d.head.position.copy(d.head.anchor).sub(d.back.anchor).applyQuaternion(d.back.quaternion).add(d.back.position);
		d.head.position.y+=0.003*sin(1.96*t+i);
		const dogSide=visit ? -sin(visit.heading+0.448) : -0.6;
		const look=turn*0.396+0.494*dogSide*glance+0.055*sin(t*0.82+i)+gaze;
		const tilt=rest*(0.083*sin(t*0.51+i)+0.046*sin(t*1.11)-0.11*(i%2===0?1:-1));
		d.head.rotation.set(0.032*sin(t+0.3*i),look,reading?-0.435-0.148*sin(t*0.7):-0.038-glance*0.413+0.031*sin(2*phase)*motion+tilt,'YZX');
		d.blink.position.copy(d.blink.anchor).sub(d.head.anchor).applyQuaternion(d.head.quaternion).add(d.head.position);
		d.blink.quaternion.copy(d.head.quaternion);
		// 目線が首よりわずかに早く動き、視線を戻す途中でまばたきする。
		const since=(t+1.176+0.83*i)%(3.94+0.17*i);
		const blinkAt=1.03+0.51*sin(0.59*t+i)+0.29*sin(1.173*t+2*i);
		const opening=smoothstep(Math.abs(since-blinkAt),0.015,since<blinkAt?0.087:0.141);
		const squint=0.041*sin(0.73*t+i)+0.063*glance+0.04*rest;
		d.blink.scale.y=0.034+(0.966-squint)*opening;
		const ahead=checkDog(t+0.125);
		// 小さな注視点の切り替えを、頭を振る周期からずらす。
		const refocus=Math.tanh(9*sin(1.91*t+i*1.65+sin(t*0.71)));
		const glanceSide=reading?0.00146*sin(t*2.53):-0.00172*dogSide*ahead-0.00119*turn+0.00044*refocus-0.0021*gaze;
		const glanceDown=reading?-0.00105:-0.00027-0.00094*ahead+0.00021*sin(t*1.61);
		d.gaze.position.set(0,glanceDown*opening,glanceSide).applyQuaternion(d.head.quaternion).add(d.blink.position);
		d.gaze.quaternion.copy(d.head.quaternion);
		d.gaze.scale.y=d.blink.scale.y;
		d.hair.position.copy(d.hair.anchor).sub(d.head.anchor).applyQuaternion(d.head.quaternion).add(d.head.position);
		d.hair.quaternion.copy(d.head.quaternion);
		d.hair.rotateZ(0.13*sin(phase*2-0.74)*motion+0.064*sin(t*2.4));
		d.hair.rotateX(0.116*sin(phase)*motion);
		if(canopy) canopy.visible=wet;
		for(let k=0;k<2;k++) {
			const sign=k*2-1;
			const u=(f+0.5*k)%1;
			const thigh=d.hip[k],calf=d.shin[k],foot=d.boots[k];
			const [x,y,pitch]=reading?[0.078*sign,0.081,0]:step(u,stride);
			// 接地している足の位置とつま先の向きは、胴体の旋回に巻き込まず路面に固定する。
			let yaw=-0.041*sign;
			if (visit) {
				const landing=visit.feet[k];
				foot.position.set(landing.x,0.081+0.073*landing.lift,landing.z);
				yaw+=landing.yaw;
			} else if (center) {
				const footfall=promenadeAt(travel+x*pathScale,0.082*sign*pathScale);
				const dx=(footfall.x-center.x)/pathScale, dz=(footfall.z-center.z)/pathScale;
				const c=cos(center.heading), s=sin(center.heading);
				foot.position.set(c*dx-s*dz,y,s*dx+c*dz);
				yaw+=footfall.heading-center.heading;
			} else {
				foot.position.set(x,y,0.082*sign);
			}
			foot.rotation.set(0,yaw,visit ? visit.feet[k].pitch*0.37 : pitch,'YZX');
			ball[k].copy(foot.position);
			thigh.position.set(-twist*0.107*sign,base+0.006*sign*sin(phase)*motion,0.085*sign+shift);
			dir.subVectors(foot.position,thigh.position);
			const length=hypot(dir.x,dir.y);
			const along=(length*length+0.434**2-0.419**2)/(2*length);
			const forward=Math.sqrt(Math.max(0,0.434**2-along*along));
			calf.position.copy(thigh.position).addScaledVector(dir,along/length);
			calf.position.x-=forward*dir.y/length;
			calf.position.y+=forward*dir.x/length;
			for (const joint of [thigh,calf]) {
				dir.subVectors(joint===thigh?calf.position:foot.position,joint.position);
				joint.rotation.set(-Math.atan2(dir.z,hypot(dir.x,dir.y)),0,Math.atan2(dir.x,-dir.y),'ZXY');
				joint.scale.y=dir.length()/(joint===thigh?0.431:0.399);
			}
			const upper=d.sleeves[k], fore=d.wrists[k];
			const hold=lead && k===1;
			const umbrellaHand=wet && k===0;
			// 見晴らしのよい場所で荷物を持ち直し、ゆっくり腕を戻す。
			const adjust=rest*smoothstep(sin(0.531*t+i),0.726,0.977)*(k===1?1:0);
			const a=reading ? 0.233 : hold ? 0.086+0.048*sin(phase)*motion : umbrellaHand ? 0.244 : -0.115-0.339*cos(tau*(u-0.066))*motion+0.301*adjust;
			const b=reading ? 1.94 : hold ? 1.27+0.072*cos(phase-0.33)*motion+0.296*adjust : umbrellaHand ? 2.17 : a+0.38+0.12*sin(tau*u)*motion+1.337*adjust;
			upper.position.copy(upper.anchor).sub(d.back.anchor).applyQuaternion(d.back.quaternion).add(d.back.position);
			upper.rotation.set(-sign*(reading?0.066:0.126),0,a,'ZXY');
			fore.position.set(0,-0.295,0).applyQuaternion(upper.quaternion).add(upper.position);
			fore.rotation.set(sign*(reading?0.349:umbrellaHand?0.28:hold?0.078:-0.015),0,b,'ZXY');
			pos.set(0,-0.334,0).applyQuaternion(fore.quaternion).add(fore.position);
			if (hold) grip.copy(pos);
			if (umbrellaHand) {
				if (!canopy) {
					canopy=new THREE.Mesh(umbrella(i),items);
					root.add(canopy);
				}
				canopy.position.copy(pos);
				canopy.rotation.set(0.135,0.08*sin(phase),0.263);
			}
		}
		// 摺り足では畳まれ、脚が前に出ると布の表側だけが腿に沿って持ち上がる。
		d.train.position.copy(d.drop.position);
		const left=d.hip[0].rotation.z, right=d.hip[1].rotation.z;
		d.drop.rotation.z=Math.max(0.022,left,right)*0.313+0.013*sin(2*phase-1.8);
		d.train.rotation.set(roll*0.5,-twist*0.39,Math.min(0,left,right)*0.37-0.022,'YZX');
	}
	return {root,mesh,pose,grip,ball,joints:d,dispose() {d.g.dispose(); skel.dispose(); canopy?.geometry.dispose();}};
}

// 廊下で読書する住人は共通の読書姿勢を一度だけ焼く。奥の部屋では骨の更新も不要。
export function createResidents(parent,coatMaterial=options=>new THREE.MeshStandardMaterial(options)) {
	const yarn = garmentMap();
	const mat=coatMaterial({vertexColors:true,map:yarn,side:THREE.DoubleSide,roughness:0.856});
	const items=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:0.72});
	const actors=[], readers=[], pages=[];
	const probe=V();
	function bake(i) {
		const figure=rig(i,mat,true);
		figure.pose(i*0.45,0,false,false);
		figure.root.updateMatrixWorld(true);
		const g=figure.mesh.geometry.clone();
		const points=g.attributes.position;
		for(let k=0;k<points.count;k++) {
			probe.fromBufferAttribute(points,k);
			figure.mesh.applyBoneTransform(k,probe);
			points.setXYZ(k,probe.x,probe.y,probe.z);
		}
		g.deleteAttribute('skinIndex');
		g.deleteAttribute('skinWeight');
		g.computeVertexNormals();
		g.computeBoundingSphere();
		figure.dispose();
		return g;
	}
	function walker(i, detail) {
		const previous = actors[i];
		if (!previous || previous.detail !== detail) {
			const actor = rig(i, mat, false, items, detail);
			actor.detail = detail;
			previous?.root.removeFromParent();
			previous?.dispose();
			actors[i] = actor;
			actor.root.name = 'walker-' + i;
			actor.root.visible = false;
			parent.add(actor.root);
		}
		return actors[i];
	}
	function reader(i) {
		if (!readers[i]) {
			const k = i % 4;
			pages[k] ??= bake(k);
			const obj = readers[i] = new THREE.Mesh(pages[k], mat);
			obj.name = 'reader-' + i;
			obj.visible = false;
			parent.add(obj);
		}
		return readers[i];
	}
	return {
		walker, reader,
		begin(){
			for(const actor of actors) if(actor) actor.root.visible=false;
			for(const obj of readers) if(obj) obj.visible=false;
		},
		walk(i,x,y,z,heading,scale,t,distance,lead,wet,closeup,garden=false,detail=closeup,visit=null) {
			const actor = walker(i, detail);
			actor.root.visible=true;
			actor.mesh.castShadow=closeup;
			actor.root.position.set(x,y,z);
			actor.root.rotation.y=heading;
			actor.root.scale.setScalar(scale);
			actor.pose(t,distance,lead,wet,garden ? scale : 0,visit);
			actor.root.updateMatrix();
			return actor;
		},
		read(i,x,y,z,heading,scale,t) {
			const obj = reader(i);
			obj.visible=true;
			obj.position.set(x,y,z);
			obj.rotation.set(0,heading+sin(0.52*t+i)*0.079,0.018*sin(t+i),'YZX');
			obj.scale.setScalar(scale);
		},
		dispose() {
			for(const actor of actors) actor?.dispose();
			for(const mesh of readers) mesh?.removeFromParent();
			for(const g of pages) g?.dispose();
			yarn.dispose();
			items.dispose();
			mat.dispose();
		},
	};
}

