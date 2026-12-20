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
uniform float uCityOn, uPx, uTime; // uPx = metres per screen pixel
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
  float k = texture(uMask, uLandPos + (m + wob * min(2500., 30. * uPx)) * uLandScale).r;
  vec2 out2 = step(vec2(0.), uLandPos + m * uLandScale) * step(uLandPos + m * uLandScale, vec2(1.)); k *= out2.x * out2.y;
  float g = dot(col, vec3(.3, .59, .11));
  vec3 dimmed = mix(vec3(g), col, .55) * .46 * smoothstep(.06, .6, k + (b.g - .5) * .2);
  o = vec4(mix(dimmed, col, smoothstep(.84, .93, k)), 1.);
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

export const spriteVS = HEAD + `
in vec4 aRect, aUV; in vec2 aMeta; uniform vec2 uRes; out vec2 vUV; out float vA; flat out int vTex;
void main() {
  vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vUV = aUV.xy + q * aUV.zw; vA = aMeta.x; vTex = int(aMeta.y);
  vec2 p = (aRect.xy + q * aRect.zw) / uRes * 2. - 1.; gl_Position = vec4(p.x, -p.y, 0., 1.);
}`

export const spriteFS = HEAD + `
in vec2 vUV; in float vA; flat in int vTex; uniform sampler2D uT0, uT1, uT2, uT3, uT4; out vec4 o;
void main() { vec2 dx = dFdx(vUV), dy = dFdy(vUV); o = (vTex == 0 ? textureGrad(uT0, vUV, dx, dy) : vTex == 1 ? textureGrad(uT1, vUV, dx, dy) : vTex == 2 ? textureGrad(uT2, vUV, dx, dy) : vTex == 3 ? textureGrad(uT3, vUV, dx, dy) : textureGrad(uT4, vUV, dx, dy)) * vA; }`
