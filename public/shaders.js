const HEAD = '#version 300 es\nprecision highp float;\n'

// uOff holds the camera's noise offsets, worked out in JS because 32-bit floats are too coarse for metres x zoom.
const NOISE = `
uniform sampler2D uNoise; uniform vec2 uOff[4]; uniform vec2 uLod; // uLod = texels per screen pixel at this and the next level
uniform vec2 uRes; uniform float uMix;
vec2 fromCentre() { return (gl_FragCoord.xy - uRes * .5) * vec2(1., 2.); }
vec4 fine(vec2 p) { return mix(texture(uNoise, uOff[0] + p * uLod.x / 256.), texture(uNoise, uOff[1] + p * uLod.y / 256.), uMix); }
vec4 broad(vec2 p) { return mix(texture(uNoise, uOff[2] + p * uLod.x / 1792.), texture(uNoise, uOff[3] + p * uLod.y / 1792.), uMix); }
`

export const terrainVS = HEAD + `void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2. - 1., 0., 1.); }`

export const terrainFS = HEAD + NOISE + `
uniform sampler2D uLand, uMask, uCity, uHill, uSky; uniform vec2 uSkyPos, uSkyScale;
uniform vec2 uLandPos, uLandScale, uCityPos, uCityScale, uField[2];
uniform float uCityOn, uPx, uTime, uFog; // uPx = metres per screen pixel
out vec4 o;
float h21(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }

vec4 field(vec2 q, float crop) { // diamond farm plots with furrows
  vec2 id = floor(q), f = fract(q); float h = h21(id), k = h21(id + 71.);
  vec3 c = k < .4 ? vec3(.74, .62, .29) : k < .7 ? vec3(.50, .55, .22) : vec3(.55, .41, .25);
  float row = sin((h > .25 ? f.x : f.y) * 69.);
  vec2 e = min(f, 1. - f);
  return vec4(c * (.93 + .13 * row), step(h, crop * .62) * smoothstep(.02, .07, min(e.x, e.y)));
}
vec3 slabs(vec2 q, vec3 c) { // paving stones
  q.x += step(1., mod(q.y, 2.)) * .5; vec2 id = floor(q), f = fract(q), e = min(f, 1. - f);
  return c * (.82 + .3 * h21(id)) * (.68 + .32 * smoothstep(.02, .14, min(e.x, e.y)));
}
void main() {
  vec2 p = fromCentre(), m = p * uPx;
  vec4 n = fine(p), b = broad(p);
  vec2 wob = (n.gb - .5);
  vec2 uv = uLandPos + (m + wob * min(420., 46. * uPx)) * uLandScale;
  vec4 land = texture(uLand, uv);
  if (uCityOn > .5) {
    vec2 cu = uCityPos + (m + wob * min(45., 30. * uPx)) * uCityScale, e = min(cu, 1. - cu);
    land = mix(land, texture(uCity, cu), smoothstep(0., .05, min(e.x, e.y)));
  }
  float k = texture(uMask, uLandPos + (m + wob * min(2500., 30. * uPx)) * uLandScale).r;
  vec2 at = uLandPos + m * uLandScale, out2 = step(vec2(0.), at) * step(at, vec2(1.)); k *= out2.x * out2.y;
  float seen = smoothstep(.84, .93, k);
  if (uFog > .5 && seen < 1.) { // unscouted: no towns, and made-up woods and meadows where the land picture ends
    vec2 gap = max(-at, at - 1.); float past = smoothstep(-.03, 0., max(gap.x, gap.y) + (b.b - .5) * .03);
    land = mix(land, texture(uLand, uv + (b.gb - .5) * .05), past);
    land.a *= seen; land = mix(land, vec4(smoothstep(.42, .58, b.r) * .9, .5 * smoothstep(.5, .6, b.a), at.x < .19 ? smoothstep(.6, .95, land.b) : 0., 0.), past * (1. - seen));
  }
  float forest = smoothstep(.15, .85, land.r + (n.g - .5) * .3), crop = land.g, water = land.b, built = smoothstep(.22, .6, land.a);

  vec3 col = mix(vec3(.44, .51, .20), vec3(.60, .60, .29), smoothstep(.36, .66, b.b));
  col = mix(col, vec3(.74, .60, .38), smoothstep(.56, .74, b.g + (n.g - .5) * .25) * .75);
  vec4 f = mix(field(uField[0] + mat2(.7071, .7071, -.7071, .7071) * p * uLod.x / 92., crop), field(uField[1] + mat2(.7071, .7071, -.7071, .7071) * p * uLod.y / 92., crop), uMix);
  col = mix(col, f.rgb, f.a * .85 * smoothstep(.3, .5, crop));
  col = mix(col, mix(vec3(.25, .31, .13), vec3(.36, .36, .17), b.g), forest * .74);
  vec3 town = mix(vec3(.72, .58, .40), slabs(uField[0] * 6. + mat2(.7071, .7071, -.7071, .7071) * p * uLod.x / 15., vec3(.72, .64, .54)), smoothstep(.40, .56, b.a + (n.g - .5) * .3));
  col = mix(col, town, built * .9);
  col *= .74 + .30 * n.r + .22 * n.g;

  float snow = smoothstep(.0, .3, texture(uSky, uSkyPos + m * uSkyScale).a) * (.72 + .5 * (b.g - .3)) * (1. - .35 * forest);
  col = mix(col, vec3(.88, .92, .98) * (.84 + .22 * n.r), clamp(snow, 0., .92));
  float hill = (texture(uHill, uLandPos + m * uLandScale).r - .5) * 2.; // sunlit slopes are warm and bright, the far sides cool and dark
  if (uFog > .5) hill *= mix(.3, 1., seen); // the heights end near the border
  col *= hill > 0. ? 1. + hill * vec3(.62, .56, .36) : 1. + hill * vec3(.78, .71, .56);

  // Sandy shore, foam line, then water that darkens away from the bank.
  float w = water + (n.b - .5) * .10;
  col = mix(col, vec3(.86, .74, .53) * (.86 + .22 * n.r), smoothstep(.16, .34, w));
  vec4 r1 = texture(uNoise, uOff[0] + (p * uLod.x + vec2(uTime * 9., uTime * 5.)) / 256. * vec2(.8, 1.)), r2 = texture(uNoise, uOff[0] + (p * uLod.x - vec2(uTime * 7., -uTime * 6.)) / 330.);
  float rip = r1.g + r2.b - 1.;
  vec3 sea = mix(vec3(.36, .70, .86), vec3(.10, .38, .68), smoothstep(.42, .95, water)) + rip * .22 + smoothstep(.27, .42, rip) * .18;
  float wet = smoothstep(.40, .46, w);
  col = mix(col, sea, wet);
  col = mix(col, vec3(.95, .98, 1.), (1. - smoothstep(.0, .035, abs(w - .455 - sin(uTime * .9 + b.g * 20.) * .012))) * .55 * step(.02, water));

  // Beyond the border: fog of war, then unexplored black.
  float g = dot(col, vec3(.3, .59, .11));
  vec3 dimmed = mix(vec3(g), col, .55) * .46 * smoothstep(.06, .6, k + (b.g - .5) * .2);
  if (uFog > .5) dimmed = mix(vec3(g), col, .6) * vec3(.52, .53, .57) + vec3(.030, .034, .045) * smoothstep(.35, .7, b.g);
  o = vec4(mix(dimmed, col, seen), 1.);
}`

// Rain and snow where they really fall, drawn over everything. Sizes are in CSS pixels.
export const fallFS = HEAD + `
uniform sampler2D uMask, uSky; uniform vec2 uRes, uLandPos, uLandScale, uSkyPos, uSkyScale; uniform float uPx, uTime, uDpr, uSlant; out vec4 o;
float h21(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
void main() {
  vec2 m = (gl_FragCoord.xy - uRes * .5) * vec2(1., 2.) * uPx, p = gl_FragCoord.xy / uDpr;
  vec4 sky = texture(uSky, uSkyPos + m * uSkyScale);
  float seen = smoothstep(.3, .9, texture(uMask, uLandPos + m * uLandScale).r), rain = 0., snow = 0.;
  if (seen * (sky.g + sky.b) < .01) discard;
  for (float i = 0.; i < 3.; i++) {
    float size = 1. + i * .45;
    vec2 q = vec2(p.x - p.y * uSlant, p.y) / size; // streaks lean with the wind
    float c = floor(q.x / 9.), y = q.y / 70. + uTime * (7. + i + h21(vec2(c, i)) * 2.) + h21(vec2(c, i + 9.)) * 50.;
    float x = abs(fract(q.x / 9.) - .5) * 9., f = fract(y);
    rain += step(h21(vec2(c + i * 71., mod(floor(y), 997.))), sky.g * .55) * smoothstep(1.0, .2, x) * smoothstep(0., .05, f) * smoothstep(.34, .05, f);
    vec2 s = vec2(p.x - p.y * uSlant * .6 + sin(uTime * .9 + p.y / 60. + i * 2.) * 7., p.y + uTime * (42. + i * 20.)) / (24. * size), id = floor(s);
    vec2 at = .2 + .6 * vec2(h21(mod(id, 991.) + i * 13.), h21(mod(id, 983.) + i * 29. + 5.));
    snow += step(h21(mod(id, 977.) + i * 41. + 17.), sky.b * .9) * smoothstep(1.9, .7, length((fract(s) - at) * 24. * size) / (.7 + .3 * size));
  }
  float a = clamp(rain * .42, 0., .6), w = clamp(snow * .92, 0., .95), veil = sky.g * .16 + sky.b * .10;
  vec4 c = vec4(mix(vec3(.16, .20, .28), vec3(.75, .80, .88), sky.b / (sky.g + sky.b)) * veil, veil);
  c = vec4(vec3(.74, .82, .92) * a, a) + c * (1. - a); c = vec4(vec3(1.) * w, w) + c * (1. - w);
  o = c * seen;
}`

// Drifting clouds with soft shadows, seen from high up. uAt = camera in noise tiles at three sizes.
export const cloudFS = HEAD + `
uniform sampler2D uNoise, uMask, uSky; uniform vec2 uRes, uAt[3], uLandPos, uLandScale, uSkyPos, uSkyScale; uniform float uPx, uFade; out vec4 o;
float cover(vec2 m) { // the cloudier it really is, the fewer gaps
  float n = texture(uNoise, uAt[0] + m / 290000.).b * .55 + texture(uNoise, uAt[1] + m / 470000.).a * .45 + (texture(uNoise, uAt[2] + m / 90000.).b - .5) * .22;
  float from = mix(.86, .43, texture(uSky, uSkyPos + m * uSkyScale).r);
  return smoothstep(from, from + .26, n);
}
void main() {
  vec2 m = (gl_FragCoord.xy - uRes * .5) * vec2(1., 2.) * uPx;
  float a = cover(m), lit = cover(m + vec2(5000., 9000.)), shadow = cover(m + vec2(9000., 22000.)) * .30;
  vec3 c = mix(vec3(1.), vec3(.74, .78, .86), lit * a); a *= mix(.66, .42, texture(uSky, uSkyPos + m * uSkyScale).r); // a grey sky is thinner, so the map stays readable
  float seen = smoothstep(.1, .75, texture(uMask, uLandPos + m * uLandScale).r) * uFade; // none over unexplored black
  o = vec4(c * a, a + shadow * (1. - a)) * seen;
}`

export const roadVS = HEAD + `
in vec2 aPos, aNorm; in float aSide;
uniform vec2 uCam, uRes; uniform float uZ, uHalf; out float vSide;
void main() { vSide = aSide; gl_Position = vec4(((aPos - uCam) * uZ + aNorm * aSide * uHalf) * vec2(2., 1.) / uRes, 0., 1.); }`

export const roadFS = HEAD + NOISE + `
in float vSide; uniform vec3 uCol; uniform float uHalf; out vec4 o;
void main() {
  vec4 n = fine(fromCentre()); float s = abs(vSide), soft = clamp(1.6 / uHalf, .12, .6);
  float a = 1. - smoothstep(.86 - soft, .98, s + (n.g - .5) * .55);
  vec3 c = uCol * (.76 + .30 * n.r + .2 * n.g);
  c *= 1. - .16 * smoothstep(.16, .0, abs(s - .42)) * step(5., uHalf) - .25 * smoothstep(.55, .9, s);
  o = vec4(c * a, a) * .96;
}`

// Depth shared by solid buildings and sprites, for a camera looking down at 30 degrees. y = metres north, h = height, both in screen pixels.
const DEPTH = `
float depth(float y, float h) { return clamp((y * .866 - h * .5) / (4. * uRes.y), -.98, .98); }
`
export const solidVS = HEAD + `
in vec3 aPos, aNorm; in vec4 aWall; uniform vec2 uRes, uOrg; uniform float uZ, uGrow, uShadow; uniform vec3 uSun;
out vec3 vWall; flat out vec3 vNorm; flat out float vStyle;` + DEPTH + `
void main() {
  float h = aPos.z * uGrow; vec2 g = aPos.xy + uOrg;
  if (uShadow > .5) { g -= uSun.xy / uSun.z * h; h = 0.; }
  g *= uZ; h *= uZ; vWall = aWall.xyz; vNorm = aNorm; vStyle = aWall.w;
  gl_Position = vec4(vec2(g.x, g.y * .5 + h * .866) * 2. / uRes, uShadow > .5 ? .99 : depth(g.y, h), 1.);
}`
export const solidFS = HEAD + `
in vec3 vWall; flat in vec3 vNorm; flat in float vStyle; uniform float uShadow, uZ; uniform vec3 uSun; out vec4 o;
float h21(vec2 p) { p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float line(float x, float at, float half_) { float e = .7 / uZ; return 1. - smoothstep(half_ - e * .5, half_ + e, abs(x - at)); }
float rect(vec2 p, vec2 c, vec2 r) { vec2 d = abs(p - c) - r; return 1. - smoothstep(0., .8 / uZ, max(d.x, d.y)); }
void main() {
  if (uShadow > .5) { o = vec4(.05, .03, .06, 1.) * .42; o.a = .42; return; }
  int kind = int(vStyle); float s = fract(vStyle), s2 = fract(s * 17.31), near = smoothstep(1.1, 2.4, uZ); vec3 c; vec2 q = vWall.xy;
  if (vNorm.z > .12) { // roof: rows of tiles, thatch or shingles
    vec3 red = mix(vec3(.60, .22, .14), vec3(.52, .29, .18), s2);
    c = kind == 2 ? (s < .5 ? vec3(.66, .54, .32) : vec3(.40, .34, .29)) : kind == 5 ? (s < .55 ? vec3(.64, .53, .33) : vec3(.43, .36, .30)) : kind == 3 && s > .55 ? vec3(.40, .35, .32) : red;
    c *= .9 + .2 * fract(s * 7.7);
    vec2 t = q / ((kind == 2 && s < .5 || kind == 5 && s < .55) ? vec2(.35, 1.4) : vec2(.62, .72)); t.x += .5 * step(1., mod(t.y, 2.)); vec2 id = floor(t), f = fract(t);
    c *= mix(1., (.80 + .34 * h21(id)) * (.62 + .38 * smoothstep(.0, .3, f.y)) * (.8 + .2 * smoothstep(.0, .14, min(f.x, 1. - f.x))), near);
    c *= 1. - .3 * (1. - smoothstep(.0, .5, q.y)); // the eaves
  } else {
    float len = vWall.z, floors = 2.9, row = floor(q.y / floors), v = fract(q.y / floors) * floors;
    float n = max(1., floor(len / (kind == 4 ? 5. : 3.8))), cell = max(len, .1) / n, clear = smoothstep(.9, 3., uZ), col = floor(q.x / cell), x = (fract(q.x / cell) - .5) * cell;
    bool wide = len > 2.4 && q.x > 0. && q.x < len;
    vec3 plaster = s < .3 ? vec3(.90, .84, .70) : s < .55 ? vec3(.88, .74, .50) : s < .8 ? vec3(.93, .90, .82) : vec3(.80, .62, .48), dark = vec3(.13, .09, .07), wood = vec3(.31, .20, .12);
    if (kind == 1 || kind == 3) { // bricks or stone blocks
      vec2 t = q / (kind == 1 ? vec2(.62, .30) : vec2(1.1, .62)); t.x += .5 * step(1., mod(t.y, 2.)); vec2 f = fract(t), e = min(f, 1. - f);
      c = kind == 1 ? mix(vec3(.62, .29, .20), vec3(.70, .40, .27), s2) : mix(vec3(.66, .62, .54), vec3(.76, .70, .60), s2);
      c *= mix(1., (.82 + .30 * h21(floor(t))) * (.74 + .26 * smoothstep(.02, .16, min(e.x, e.y))), near);
    } else if (kind >= 5) { // round logs, or painted boards by the sea
      float w = kind == 5 ? .34 : .22, f = fract(q.y / w); c = kind == 5 ? mix(vec3(.50, .34, .20), vec3(.40, .29, .20), s2) : s < .35 ? vec3(.24, .40, .56) : s < .7 ? vec3(.52, .20, .15) : vec3(.72, .54, .26);
      c *= mix(1., (kind == 5 ? .62 + .5 * sin(f * 3.14159) : .82 + .2 * smoothstep(.0, .3, f)) * (.9 + .16 * h21(vec2(floor(q.y / w), s * 50.))), near);
      if (min(q.x, len - q.x) < .28) c = mix(c, kind == 5 ? c * .75 : vec3(.90, .88, .80), near);
    } else if (kind == 2) { float f = fract(q.y / .42); c = mix(vec3(.45, .31, .19), vec3(.36, .29, .23), s2) * mix(1., (.65 + .5 * sin(f * 3.14159)) * (.88 + .2 * h21(vec2(floor(q.y / .42), s * 50.))), near); }
    else c = kind == 4 ? vec3(.94, .91, .84) : plaster * (.95 + .08 * h21(floor(q * 1.5)));
    if (kind == 0) { // timber frame: posts, floor beams, one slanted brace in some bays
      float beam = max(max(line(abs(x), cell * .5, .11), line(v, .1, .13)), line(v, floors - .05, .08));
      if (h21(vec2(col + 3., row + s * 90.)) < .3) beam = max(beam, line(x, (v / floors - .5) * cell, .10));
      c = mix(c, wood, beam * (wide ? 1. : 0.) * smoothstep(.8, 1.6, uZ));
    }
    if (wide) {
      bool shed = kind == 2; float door = row < .5 && col == floor(n * .5) ? 1. : 0.;
      vec2 r = kind == 4 ? vec2(.7, 2.6) : shed ? vec2(.35, .35) : vec2(.46, .68), at = vec2(0., kind == 4 ? 5.6 : 1.62); vec2 w = kind == 4 ? vec2(x, q.y) : vec2(x, v);
      float hole = rect(w, at, r), frame = rect(w, at, r + .16);
      if (kind == 4 || kind == 3) { float arch = 1. - smoothstep(r.x, r.x + .8 / uZ, length(w - at - vec2(0., r.y))); hole = max(hole, arch * step(at.y + r.y, w.y)); }
      if (shed && h21(vec2(col, s * 40.)) < .6 || vWall.z < 2.6) { hole = 0.; frame = 0.; }
      if (door > .5) { hole = rect(vec2(x, q.y), vec2(0., 1.1), vec2(shed ? .9 : .62, 1.1)); frame = rect(vec2(x, q.y), vec2(0., 1.1), vec2(shed ? 1.05 : .8, 1.28)); }
      c = mix(c, kind == 1 || kind == 3 ? vec3(.80, .74, .62) : kind >= 5 ? vec3(.88, .86, .78) : wood, frame * .85 * clear); c = mix(c, door > .5 ? vec3(.27, .16, .09) : dark, hole * mix(.45, .92, clear));
    }
    if (kind != 2) c = mix(vec3(.50, .47, .42), c, smoothstep(.35, .5, q.y)); // stone footing
    c *= .72 + .28 * smoothstep(.0, 1.6, q.y);
  }
  float lit = max(dot(vNorm, uSun), 0.);
  o = vec4(c * (vec3(.56, .54, .60) + vec3(.80, .74, .60) * lit), 1.);
}`

export const spriteVS = HEAD + `
in vec4 aRect, aUV; in vec3 aMeta; uniform vec2 uRes; out vec2 vUV; out float vA; flat out int vTex;` + DEPTH + `
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vUV = aUV.xy + q * aUV.zw; vA = aMeta.x; vTex = int(aMeta.y);
  vec2 px = aRect.xy + q * aRect.zw, p = px / uRes * 2. - 1.;
  gl_Position = vec4(p.x, -p.y, depth(uRes.y - aMeta.z * 2., (aMeta.z - px.y) / .866) - .002, 1.); // an upright card at its foot, a touch closer so walls do not cut into it
}`

export const spriteFS = HEAD + `
in vec2 vUV; in float vA; flat in int vTex; uniform sampler2D uT0, uT1, uT2, uT3, uT4, uT5; out vec4 o;
void main() { vec2 dx = dFdx(vUV), dy = dFdy(vUV); o = (vTex == 0 ? textureGrad(uT0, vUV, dx, dy) : vTex == 1 ? textureGrad(uT1, vUV, dx, dy) : vTex == 2 ? textureGrad(uT2, vUV, dx, dy) : vTex == 3 ? textureGrad(uT3, vUV, dx, dy) : vTex == 4 ? textureGrad(uT4, vUV, dx, dy) : textureGrad(uT5, vUV, dx, dy)) * vA; }`
