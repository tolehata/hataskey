// SPDX-FileCopyrightText: Tolehata and hatasaba-project
// SPDX-License-Identifier: AGPL-3.0-only

// 背景。番号はシェーダーの room と同じ並び。pitch は、壁と机が両方入る初めの視点の高さ。
export const rooms = [
	{ id: 'bench', pitch: 0.755 },
	{ id: 'desk', pitch: 0.27 },
	{ id: 'bath', pitch: 0.23 },
	{ id: 'porch', pitch: 0.27 },
	{ id: 'night', pitch: 0.25 },
];

// 部屋の明るさ。作業面に触れるすべての材質で共有する。
export const roomGLSL = `
  precision highp int;
  uniform int room;
  vec3 ambient(){
    if(room==1)return vec3(1.02,.985,.94);
    if(room==2)return vec3(.99,1.01,1.02);
    if(room==3)return vec3(1.03,1.01,.94);
    if(room==4)return vec3(.53,.54,.60);
    return vec3(1.);
  }
  vec3 beam(){
    if(room==4)return vec3(1.12,1.18,1.34);
    if(room==3)return vec3(1.3,1.17,.95);
    return vec3(1.);
  }
  float dim(){return room==4?.62:1.;}
`;

// 四角い部屋の壁と、床の地の色。壁は光線との交点から直接描くので、形状もテクスチャも持たない。
export const sceneryGLSL = `
  const float R=9.;
  const float FACE=.43;
  float hs(vec2 s){vec3 a=fract(s.xyx*vec3(.1031,.11369,.13787));a+=dot(a,a.yzx+19.19);return fract((a.x+a.y)*a.z);}
  float ns(vec2 s){vec2 i=floor(s),f=fract(s);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
  float fb(vec2 s){return .55*ns(s)+.29*ns(s*2.13+7.1)+.16*ns(s*4.31+3.7);}
  // 目地や板の継ぎ目。遠くで線が画素より細くなったら平均の濃さへ寄せ、ちらつきを防ぐ。
  float seam(float x,float w,float a){float f=abs(fract(x-.5)-.5);return mix(1.-smoothstep(w,w+max(a*1.3,.004),f),2.*w,smoothstep(.22,.7,a));}
  float aa(float d,float a){return smoothstep(-a,a,d);}
  // 部屋は一辺 2R の四角。初めの視点の正面に壁が平らに来る向きで置く。
  // 部屋の外から見るときは向こう側の壁だけを使い、手前の壁は描かない。
  vec2 turn(vec2 p){float k=cos(FACE),s=sin(FACE);return vec2(k*p.x+s*p.y,-s*p.x+k*p.y);}
  float wallDistance(vec3 c,vec3 d){
    vec2 o=turn(c.xy),v=turn(d.xy);
    vec2 t=(R*sign(v)-o)/(abs(v)+1e-5)*sign(v);
    return t.x<0.||t.y<0.?max(t.x,t.y):min(t.x,t.y);
  }
  vec3 pane4(vec2 w,float a,vec3 wall,vec3 frame,vec3 glass){
    vec2 h=vec2(1.75,1.9);vec2 e=abs(w)-h;
    float box=max(e.x,e.y);
    float bar=min(abs(w.x),abs(w.y+.35));
    vec3 c=mix(glass,frame,1.-aa(bar-.055,a));
    c=mix(c,frame,aa(box+.1,a));
    return mix(c,wall,aa(box-.06,a));
  }
  vec3 mural(vec2 w,float a){
        float z=w.y;
    vec3 c=mix(vec3(.90,.945,.915),vec3(.42,.69,.86),smoothstep(1.9,5.5,z));
    // 富士：裾の長い稜線と、ぎざぎざの雪
    float x=w.x-.75,m=1.72+3.25*exp(-pow(abs(x)*.47,.88))-.10*smoothstep(.34,.0,abs(x));
    m=min(m,4.62+.06*sin(x*19.));
    vec3 fuji=mix(vec3(.33,.53,.70),vec3(.17,.34,.56),smoothstep(1.9,4.3,z));
    fuji*=1.-.13*smoothstep(-.15,.5,x+.35*(ns(vec2(x*3.,z*2.))-.5));
    float snow=3.72+.34*abs(fract(x*1.55+.2)-.5)*2.+.15*ns(vec2(x*7.,2.));
    fuji=mix(fuji,mix(vec3(.985,.99,.97),vec3(.80,.88,.93),smoothstep(-.1,.45,x)),aa(z-snow,a*1.5));
    c=mix(c,fuji,aa(m-z,a*1.4));
    // 雲：両端の丸い帯
    for(int i=0;i<4;i++){float k=float(i);vec2 o=vec2(mod(k*4.7+1.3,13.)-6.4,2.72+.55*mod(k*1.7,3.));vec2 q=w-o;q.x-=clamp(q.x,-.85-.2*k,.9);c=mix(c,vec3(.975,.985,.97),.94*aa(.155-length(q),a));}
    // 海と波
    float sea=1.98;
    vec3 water=mix(vec3(.12,.40,.60),vec3(.36,.66,.78),smoothstep(1.1,sea,z));
    float wave=abs(z-(1.3+.055*abs(sin(w.x*2.1))))-.016;
    wave=min(wave,abs(z-(1.56+.04*abs(sin(w.x*2.9+1.))))-.013);
    water=mix(water,vec3(.93,.97,.96),1.-aa(wave,a));
    c=mix(c,water,aa(sea-z,a));
    // 松の島
    vec2 s=w-vec2(-4.05,1.96);
    float rock=.34*sqrt(max(0.,1.-s.x*s.x/1.9))+.06*ns(vec2(s.x*5.,1.))-s.y;
    c=mix(c,vec3(.34,.30,.27),aa(rock,a)*step(-.06,s.y)*step(abs(s.x),1.38));
    float trunk=abs(s.x+.1-.24*sin(s.y*1.9))-.055;
    c=mix(c,vec3(.33,.22,.16),(1.-aa(trunk,a))*step(.2,s.y)*step(s.y,1.75));
    float leaf=-1.;
    for(int i=0;i<5;i++){float k=float(i);vec2 o=vec2(-.1+.24*sin((.75+k*.27)*1.9)+(mod(k,2.)*2.-1.)*(.52-.1*k),.78+k*.27);vec2 q=(s-o)/vec2(.66-.08*k,.19);leaf=max(leaf,(1.-length(q)+.12*(ns(s*9.)-.5))*.19);}
    c=mix(c,mix(vec3(.11,.33,.22),vec3(.22,.46,.27),smoothstep(.0,.13,leaf)),aa(leaf,a));
    return c;
  }
  vec3 backdrop(vec3 c,vec3 d){
    float t=wallDistance(c,d);
    vec3 P=c+t*d;
    vec2 Q=turn(P.xy),v=turn(d.xy);
    bool side=abs(Q.x)>abs(Q.y);
    float u=side?(Q.x>0.?-Q.y:Q.y):(Q.y>0.?Q.x:-Q.x),z=max(0.,P.z);
    float a=t*.0011/max(.16,abs(side?v.x:v.y));
    float toSun=!side&&Q.y>0.?u+1.96:60.;
    float corner=R-abs(u);
    float glow=exp(-.055*toSun*toSun-.10*(z-5.2)*(z-5.2));
    vec3 col;
    if(room==1){
      float grain=fb(vec2(u*5.,z*.7)),rail=.98;
      vec3 wood=mix(vec3(.55,.385,.25),vec3(.66,.475,.315),grain);
      wood*=1.-.42*seam(u/.92,.014,a/.92);
      wood*=1.-.20*(1.-aa(z-.2,a));
      vec3 wall=vec3(.895,.835,.735)+.028*(fb(vec2(u,z)*1.9)-.5)+vec3(.10,.085,.05)*glow;
      wall=pane4(vec2(toSun+.2,z-3.25),a,wall,vec3(.98,.955,.90),vec3(.95,.975,.965));
      col=mix(wood,wall,aa(z-rail,a));
      float cap=abs(z-rail)-.055;
      col=mix(col,vec3(.72,.535,.36),1.-aa(cap,a));
      col*=1.-.16*smoothstep(.22,.0,rail-.055-z)*step(z,rail-.055);
    }else if(room==2){
      vec2 k=vec2(u,z)/.245;
      float line=max(seam(k.x,.022,a/.245),seam(k.y,.022,a/.245));
      vec3 tile=vec3(.895,.935,.935)+.035*(hs(floor(k+.5))-.5);
      tile=mix(tile,vec3(.16,.40,.60),aa(z-.49,a)*aa(.60-z,a));
      tile=mix(tile,vec3(.70,.78,.79),line);
      col=mix(tile,mural(vec2(u/.72,1.1+(z-.735)/.70),a/.7),aa(z-.735,a));
      vec3 plaster=vec3(.93,.935,.90)+vec3(.07,.06,.04)*glow;
      plaster=pane4(vec2(toSun,z-6.3),a,plaster,vec3(.58,.42,.29),vec3(.97,.985,.97));
      col=mix(col,plaster,aa(z-3.95,a));
      float beamLine=min(abs(z-.735)-.03,abs(z-3.95)-.06);
      col=mix(col,vec3(.42,.29,.20),1.-aa(beamLine,a));
    }else if(room==3){
      vec3 sky=mix(vec3(.93,.945,.88),vec3(.60,.79,.88),smoothstep(2.,9.,z))+vec3(.09,.06,.0)*glow;
      // 遠い山と木立は角で途切れないよう、部屋を回る向きに続く値で描く。正面の壁では u と同じ。
      float far=Q.x+Q.y-R;
      float hill=3.35+.75*sin(far*.19+.6)+.3*sin(far*.47);
      col=mix(sky,vec3(.66,.775,.735),aa(hill-z,a*3.));
      float tree=2.35+.95*fb(vec2(far*.62,3.))+.34*fb(vec2(far*2.9,z*2.));
      vec3 leaf=mix(vec3(.23,.385,.22),vec3(.475,.61,.315),smoothstep(.28,.72,fb(vec2(far,z)*2.7)+.13*(z-2.2)));
      col=mix(col,leaf,aa(tree-z,a*2.5));
      // 竹垣
      float w=.30,cell=floor(u/w),f=fract(u/w)-.5,topz=1.74+.05*hs(vec2(cell,4.));
      float shade=sqrt(max(0.,1.-4.*f*f*.96));
      vec3 bamboo=mix(vec3(.50,.43,.23),vec3(.83,.755,.49),shade)*(.91+.16*hs(vec2(cell,1.)));
      float node=abs(fract((z+.9*hs(vec2(cell,2.)))/.83)-.5)*.83;
      bamboo*=1.-.24*(1.-aa(node-.012,a));
      bamboo=mix(vec3(.69,.615,.385)*(.95+.1*hs(vec2(cell,1.))),bamboo,1.-smoothstep(.25,.8,a/w));
      for(int i=0;i<2;i++){float h=.46+.86*float(i),r=(z-h)/.085;vec3 rail=mix(vec3(.47,.40,.21),vec3(.80,.72,.45),sqrt(max(0.,1.-r*r)));bamboo=mix(bamboo,rail,1.-aa(abs(z-h)-.085,a));float knot=max(abs(mod(u,w*4.)-w*2.)-.045,abs(z-h)-.12);bamboo=mix(bamboo,vec3(.16,.13,.10),1.-aa(knot,a));}
      col=mix(col,bamboo,aa(topz-z,a));
    }else if(room==4){
      vec3 wall=mix(vec3(.115,.15,.225),vec3(.15,.195,.285),smoothstep(0.,5.,z))+.012*(fb(vec2(u,z)*1.7)-.5);
      wall+=vec3(.05,.07,.10)*glow;
      vec2 w=vec2(toSun-.15,z-2.95);
      vec3 night=mix(vec3(.17,.24,.38),vec3(.075,.115,.215),smoothstep(-1.5,1.9,w.y));
      vec2 m=w-vec2(.78,.72);
      night=mix(night,vec3(.93,.93,.84),aa(.30-length(m),a));
      vec2 st=w*3.4;float star=hs(floor(st));
      night+=vec3(.75,.8,.9)*step(.86,star)*(1.-smoothstep(.03,.03+a*3.4,length(fract(st)-.5)));
      float town=-1.25+.34*step(.45,hs(vec2(floor(w.x*2.6),9.)))+.22*hs(vec2(floor(w.x*2.6),5.));
      vec3 house=vec3(.05,.072,.13);vec2 wi=vec2(w.x*7.8,w.y*6.);
      house=mix(house,vec3(.98,.80,.47),step(.77,hs(floor(wi)+3.))*step(.25,fract(wi.x))*step(fract(wi.x),.75)*step(.3,fract(wi.y))*step(fract(wi.y),.8));
      night=mix(night,house,aa(town-w.y,a));
      col=pane4(w,a,wall,vec3(.235,.285,.385),night);
      col=mix(col,vec3(.085,.11,.17),1.-aa(z-.32,a));
      col=mix(col,vec3(.20,.25,.35),1.-aa(abs(z-.32)-.018,a));
    }else{
      // 継ぎ目のない壁。作業台の色からゆるく立ち上げる。
      col=mix(vec3(.49,.63,.685),vec3(.665,.775,.80),smoothstep(0.,6.,z))+vec3(.12,.105,.075)*glow;
    }
    if(room>0){col*=1.-.20*exp(-z*3.2);if(room!=3)col*=1.-.16*exp(-corner*1.7);}
    return col;
  }
  // 床の地の色と、窓の照り返しの強さ
  vec3 ground(vec2 p,out float polish){
    vec2 q=turn(p),w=fwidth(q);
    polish=1.;
    if(room==1||room==3){
      bool porch=room==3;
      float width=porch?1.24:1.92;
      vec2 b=porch?q.yx:q;float bw=porch?w.x:w.y;
      b.y+=.37;
      float id=floor(b.y/width),shift=hs(vec2(id,3.))*17.;
      float warp=fb(vec2(b.x*.23+shift,b.y*1.15));
      float ring=.5+.5*sin((b.y*5.1+warp*9.5+shift)*2.2);
      float fine=ns(vec2(b.x*2.3+shift,b.y*48.))*(1.-smoothstep(.008,.05,bw));
      vec3 c=porch?mix(vec3(.60,.425,.27),vec3(.755,.57,.375),.30+.45*warp+.25*ring):mix(vec3(.665,.485,.325),vec3(.825,.655,.47),.28+.42*warp+.30*ring);
      c*=.955+.075*fine;
      c*=.93+.13*hs(vec2(id,8.));
      c*=1.-.55*seam(b.y/width,.0065,bw/width);
      float joint=abs(b.x-(hs(vec2(id,6.))-.5)*13.);
      c*=1.-.45*(1.-smoothstep(.009,.012+fwidth(b.x),joint))*(porch?0.:1.);
      polish=porch?1.5:.9;
      if(porch){
        float edge=q.y-4.7;
        vec3 moss=mix(vec3(.33,.43,.20),vec3(.56,.63,.33),fb(q*2.1));
        float n=floor(q.x/3.1+.5);vec2 st=q-vec2(n*3.1+.7*hs(vec2(n,2.))-.35,6.55+.75*hs(vec2(n,5.)));
        float stone=1.-length(st*vec2(1.06,1.62))+.16*(fb(st*2.6+n)-.5);
        moss*=1.-.35*smoothstep(-.16,.0,stone);
        moss=mix(moss,mix(vec3(.55,.55,.51),vec3(.72,.715,.67),fb(q*6.)),aa(stone,w.y));
        moss*=1.-.55*exp(-max(0.,edge)*2.3);
        c=mix(c,moss,aa(edge,w.y));
        c*=1.-.35*(1.-smoothstep(.02,.03+w.y,abs(edge)));
        if(edge>0.)polish=0.;
      }
      return c;
    }
    if(room==2){
      vec2 t=q/.74;vec2 id=floor(t+.5);
      float line=max(seam(t.x,.021,w.x/.74),seam(t.y,.021,w.y/.74));
      float h=hs(id+31.);
      vec3 c=mix(vec3(.79,.875,.885),vec3(.865,.925,.92),h);
      c=mix(c,mix(vec3(.36,.60,.74),vec3(.50,.71,.80),hs(id)),step(.885,h));
      c=mix(c,vec3(.625,.70,.705),line);
      polish=3.2*(1.-line);
      return c;
    }
    float cloth=.5+.5*sin(q.x*88.)*sin(q.y*88.)*(1.-smoothstep(.01,.03,max(w.x,w.y)));
    polish=.5;
    return vec3(.30,.37,.50)*(.955+.05*cloth+.05*fb(q*.8));
  }
`;
