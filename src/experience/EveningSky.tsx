import { useMemo, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { grade } from './grade'

const vertex = /* glsl */ `
varying vec3 vDir;
void main() {
  // Center the sky on the camera so the distant fly-in never clips its far side.
  vec4 world = vec4(cameraPosition + position, 1.0);
  vDir = position;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`

const fragment = /* glsl */ `
varying vec3 vDir;
uniform vec3 uZenith;
uniform vec3 uLavender;
uniform vec3 uPink;
uniform vec3 uPeach;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uMist;
uniform vec3 uWind;

float hash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float noise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i), hash(i + vec3(1.0, 0.0, 0.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
    mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),
        mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
    f.z
  );
}

float fbm(vec3 p) {
  float value = 0.0;
  float weight = 0.5;
  value += noise(p) * weight;
  p = p * 2.03 + 11.7;
  weight *= 0.5;
  value += noise(p) * weight;
  p = p * 2.02 + 7.1;
  weight *= 0.5;
  value += noise(p) * weight;
  p = p * 2.01 + 3.3;
  weight *= 0.5;
  value += noise(p) * weight;
  return value;
}

float windWisp(vec3 point, vec3 wind, vec3 across, float drift) {
  // Stretch the noise along the flight path and advect it into the oncoming camera.
  vec3 field = vec3(dot(point, across) * 0.62, point.y * 0.8, dot(point, wind) * 0.085 + drift);
  return smoothstep(0.49, 0.81, noise(field));
}

void main() {
  vec3 dir = normalize(vDir);
  float height = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);

  vec3 col = mix(uPeach, uPink, smoothstep(0.5, 0.66, height));
  col = mix(col, uLavender, smoothstep(0.58, 0.82, height));
  col = mix(col, uZenith, smoothstep(0.74, 0.98, height));

  vec3 sunDir = normalize(uSunDir);
  float sunDot = max(dot(dir, sunDir), 0.0);
  float glow = pow(sunDot, 4.0);

  vec3 samplePos = vec3(dir.x * 1.7, dir.y * 2.4 + 1.45, dir.z * 1.7) + vec3(uTime * 0.008, 0.0, 0.0);
  float warp = fbm(samplePos * 0.7);
  vec3 warped = samplePos + vec3(warp, fbm(samplePos.yzx + 4.0), fbm(samplePos.zxy + 9.0)) * 0.85;
  float masses = fbm(warped);
  float threads = fbm(warped * 2.15 + 3.7);
  float cover = smoothstep(0.47, 0.6, masses);
  float body = smoothstep(0.56, 0.72, masses);
  float fringe = smoothstep(0.62, 0.8, threads) * (1.0 - cover);
  cover = clamp(cover + fringe * 0.4, 0.0, 1.0);

  vec3 shade = vec3(0.84, 0.76, 0.9);
  vec3 lit = vec3(1.0, 0.97, 0.93);
  vec3 cloudColor = mix(shade, lit, body);
  cloudColor = mix(cloudColor, uSunColor, glow * 0.35);
  col = mix(col, cloudColor, cover);
  col = mix(col, uSunColor, glow * (1.0 - cover * 0.65) * 0.45);

  if (uMist > 0.001) {
    vec3 wind = normalize(vec3(uWind.x, 0.0, uWind.z));
    vec3 across = vec3(-wind.z, 0.0, wind.x);
    float nearMist = windWisp(cameraPosition + dir * 6.0, wind, across, uTime * 1.1);
    float farMist = windWisp(cameraPosition + dir * 17.0, wind, across, uTime * 0.52 + 12.0);
    float wisps = nearMist * 0.49 + farMist * 0.27;
    float veil = 1.0 - smoothstep(0.25, 0.86, abs(dir.y));
    vec3 mistColor = mix(vec3(0.86, 0.83, 0.95), vec3(1.0, 0.94, 0.86), nearMist);
    col = mix(col, mistColor, uMist * veil * wisps);
  }

  float scale = 720.0;
  vec3 cell = floor(dir * scale);
  vec3 local = fract(dir * scale) - 0.5;
  float roll = hash(cell);
  float star = smoothstep(0.012, 0.0, length(local)) * step(0.9993, roll);
  float overhead = smoothstep(0.78, 0.9, height);
  col += vec3(0.93, 0.94, 1.0) * star * overhead * (1.0 - cover) * 0.35;

  gl_FragColor = vec4(col, 1.0);
}
`

export type IntroAtmosphere = { mist: number; wind: THREE.Vector3 }

export function EveningSky({ introAtmosphere }: { introAtmosphere: RefObject<IntroAtmosphere> }) {
  const sunDir = useMemo(() => new THREE.Vector3(...grade.sunDir).normalize(), [])
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uZenith: { value: new THREE.Color('#6e8cc4') },
          uLavender: { value: new THREE.Color('#c0aed6') },
          uPink: { value: new THREE.Color('#e7b7c6') },
          uPeach: { value: new THREE.Color('#f6d3bf') },
          uSunColor: { value: new THREE.Color('#ffe6cc') },
          uSunDir: { value: sunDir },
          uTime: { value: 0 },
          uMist: { value: 1 },
          uWind: { value: new THREE.Vector3(1, 0, 0) },
        },
        vertexShader: vertex,
        fragmentShader: fragment,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
      }),
    [sunDir],
  )

  useFrame(({ clock }) => {
    material.uniforms.uTime.value = clock.elapsedTime
    material.uniforms.uMist.value = introAtmosphere.current.mist
    material.uniforms.uWind.value.copy(introAtmosphere.current.wind)
  })

  return (
    <mesh material={material} frustumCulled={false} renderOrder={-3}>
      <sphereGeometry args={[90, 48, 32]} />
    </mesh>
  )
}
