// 텍스처 · 모델 · HDR 로딩
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { RGBELoader } from '../vendor/loaders/RGBELoader.js';
import { MeshoptDecoder } from '../vendor/libs/meshopt_decoder.module.js';

export const manager = new THREE.LoadingManager();
const textureLoader = new THREE.TextureLoader(manager);
const gltfLoader = new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder);
let maxAnisotropy = 8;
export function setRenderer(renderer) { maxAnisotropy = renderer.capabilities.getMaxAnisotropy(); }

export function tex(path, { color = false, repeat = [1, 1], mipmaps = true } = {}) {
  const texture = textureLoader.load(path);
  if (color) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAnisotropy;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(...repeat);
  if (!mipmaps) { texture.generateMipmaps = false; texture.minFilter = THREE.LinearFilter; }
  return texture;
}

export function loadGLTF(path) {
  return new Promise((resolve, reject) => gltfLoader.load(path, resolve, undefined, reject));
}

// 없는 파일이면 null (새 모델처럼 나중에 추가되는 에셋용)
export function tryGLTF(path) {
  return loadGLTF(path).catch(() => null);
}

export function loadHDR(path) {
  return new Promise((resolve, reject) => new RGBELoader(manager).load(path, resolve, undefined, reject));
}

// 등장방형(360°) 이미지를 가로로 돌린다. 배경 사진과 같은 방향을 보게 맞출 때 사용
export function rollEquirect(texture, fraction) {
  const { data, width, height } = texture.image;
  const channels = data.length / (width * height);
  const shift = Math.round(fraction * width);
  const row = new data.constructor(width * channels);
  for (let y = 0; y < height; y++) {
    const start = y * width * channels;
    for (let x = 0; x < width; x++) {
      const from = start + ((x + shift) % width) * channels;
      for (let c = 0; c < channels; c++) row[x * channels + c] = data[from + c];
    }
    data.set(row, start);
  }
  texture.needsUpdate = true;
}
