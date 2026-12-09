import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();

function detectSoftwareWebGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

interface CandleSeed {
  x: number;
  baseOpen: number;
  baseClose: number;
  phase: number;
  amp: number;
  bullish: boolean;
}

export const ThreeTradingChartBackground: React.FC = () => {
  const mountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGl();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight
    );
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x161b26);
    scene.fog = new THREE.FogExp2(0x161b26, 0.017);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const envTexture = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTexture;
    pmremGenerator.dispose();

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const camera = new THREE.PerspectiveCamera(48, width / Math.max(1, height), 0.1, 140);
    camera.position.set(0, 1.15, 13.8);
    camera.lookAt(0, -0.65, -2.5);

    // 3-point warm/cool lighting rig
    const ambientLight = new THREE.AmbientLight(0x94a3b8, 0.65);
    scene.add(ambientLight);
    const hemiLight = new THREE.HemisphereLight(0x38bdf8, 0x0f172a, 1.15);
    scene.add(hemiLight);
    const keyLight = new THREE.DirectionalLight(0x93c5fd, 1.75);
    keyLight.position.set(7, 11, 9);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xf97316, 0.85);
    rimLight.position.set(-9, -1, -10);
    scene.add(rimLight);

    const disposableGeometries: THREE.BufferGeometry[] = [];
    const disposableMaterials: THREE.Material[] = [];

    // 1. 3D Perspective Horizon Floor Grid (glowing crimson-slate perspective plane)
    const gridVerts: number[] = [];
    const gridMinX = -34;
    const gridMaxX = 34;
    const gridMinZ = -26;
    const gridMaxZ = 10;
    const floorY = -3.45;
    for (let x = gridMinX; x <= gridMaxX; x += 2) {
      gridVerts.push(x, floorY, gridMinZ, x, floorY, gridMaxZ);
    }
    for (let z = gridMinZ; z <= gridMaxZ; z += 1.65) {
      gridVerts.push(gridMinX, floorY, z, gridMaxX, floorY, z);
    }
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(gridVerts, 3));
    const gridMat = new THREE.LineBasicMaterial({
      color: 0xa12b45,
      transparent: true,
      opacity: 0.62,
    });
    disposableGeometries.push(gridGeo);
    disposableMaterials.push(gridMat);
    scene.add(new THREE.LineSegments(gridGeo, gridMat));

    // 2. Primary Foreground 3D Glowing Chart Line + Ribbon + Translucent Area Fill
    const lineCount = 56;
    const linePoints: THREE.Vector3[] = [];
    const baseWaveValues: number[] = [];
    for (let i = 0; i < lineCount; i += 1) {
      const t = i / (lineCount - 1);
      const x = THREE.MathUtils.lerp(-18.5, 18.5, t);
      const val =
        Math.sin(t * Math.PI * 5.0) * 0.92 +
        Math.cos(t * Math.PI * 11.2 + 0.6) * 0.44 +
        Math.sin(t * Math.PI * 2.4) * 0.55 -
        0.95;
      baseWaveValues.push(val);
      linePoints.push(new THREE.Vector3(x, val, -0.8));
    }

    // Thick glowing 3D ribbon above the area mesh so WebGL 1px line limits never hide it
    const ribbonPositions = new Float32Array(lineCount * 2 * 3);
    const ribbonIndices: number[] = [];
    const ribbonThickness = 0.085;
    for (let i = 0; i < lineCount; i += 1) {
      const p = linePoints[i];
      const topIdx = i * 2;
      const botIdx = i * 2 + 1;
      ribbonPositions[topIdx * 3] = p.x;
      ribbonPositions[topIdx * 3 + 1] = p.y + ribbonThickness * 0.5;
      ribbonPositions[topIdx * 3 + 2] = p.z;
      ribbonPositions[botIdx * 3] = p.x;
      ribbonPositions[botIdx * 3 + 1] = p.y - ribbonThickness * 0.5;
      ribbonPositions[botIdx * 3 + 2] = p.z;
      if (i < lineCount - 1) {
        ribbonIndices.push(topIdx, botIdx, topIdx + 2);
        ribbonIndices.push(botIdx, botIdx + 2, topIdx + 2);
      }
    }
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPositions, 3));
    ribbonGeo.setIndex(ribbonIndices);
    const ribbonMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
    });
    disposableGeometries.push(ribbonGeo);
    disposableMaterials.push(ribbonMat);
    scene.add(new THREE.Mesh(ribbonGeo, ribbonMat));

    // Area curtain fill below the primary chart ribbon
    const areaPositions = new Float32Array(lineCount * 2 * 3);
    const areaIndices: number[] = [];
    for (let i = 0; i < lineCount; i += 1) {
      const p = linePoints[i];
      const topIdx = i * 2;
      const botIdx = i * 2 + 1;
      areaPositions[topIdx * 3] = p.x;
      areaPositions[topIdx * 3 + 1] = p.y;
      areaPositions[topIdx * 3 + 2] = p.z - 0.04;
      areaPositions[botIdx * 3] = p.x;
      areaPositions[botIdx * 3 + 1] = floorY;
      areaPositions[botIdx * 3 + 2] = p.z - 0.04;
      if (i < lineCount - 1) {
        areaIndices.push(topIdx, botIdx, topIdx + 2);
        areaIndices.push(botIdx, botIdx + 2, topIdx + 2);
      }
    }
    const areaGeo = new THREE.BufferGeometry();
    areaGeo.setAttribute('position', new THREE.BufferAttribute(areaPositions, 3));
    areaGeo.setIndex(areaIndices);
    const areaMat = new THREE.MeshBasicMaterial({
      color: 0x1d4ed8,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    disposableGeometries.push(areaGeo);
    disposableMaterials.push(areaMat);
    scene.add(new THREE.Mesh(areaGeo, areaMat));

    // Secondary depth emerald ribbon wave behind candles
    const secBaseValues: number[] = [];
    const secRibbonPositions = new Float32Array(lineCount * 2 * 3);
    const secRibbonIndices: number[] = [];
    for (let i = 0; i < lineCount; i += 1) {
      const t = i / (lineCount - 1);
      const x = THREE.MathUtils.lerp(-20.5, 20.5, t);
      const val =
        Math.cos(t * Math.PI * 4.4 + 1.1) * 0.85 +
        Math.sin(t * Math.PI * 9.5) * 0.35 -
        0.15;
      secBaseValues.push(val);
      const topIdx = i * 2;
      const botIdx = i * 2 + 1;
      secRibbonPositions[topIdx * 3] = x;
      secRibbonPositions[topIdx * 3 + 1] = val + 0.032;
      secRibbonPositions[topIdx * 3 + 2] = -5.4;
      secRibbonPositions[botIdx * 3] = x;
      secRibbonPositions[botIdx * 3 + 1] = val - 0.032;
      secRibbonPositions[botIdx * 3 + 2] = -5.4;
      if (i < lineCount - 1) {
        secRibbonIndices.push(topIdx, botIdx, topIdx + 2);
        secRibbonIndices.push(botIdx, botIdx + 2, topIdx + 2);
      }
    }
    const secRibbonGeo = new THREE.BufferGeometry();
    secRibbonGeo.setAttribute('position', new THREE.BufferAttribute(secRibbonPositions, 3));
    secRibbonGeo.setIndex(secRibbonIndices);
    const secRibbonMat = new THREE.MeshBasicMaterial({
      color: 0x00c853,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
    });
    disposableGeometries.push(secRibbonGeo);
    disposableMaterials.push(secRibbonMat);
    scene.add(new THREE.Mesh(secRibbonGeo, secRibbonMat));

    // 3. 3D Instanced Candlesticks (Bodies + Wicks) spanning foreground/midground
    const candleCount = 44;
    const bodyGeo = new THREE.BoxGeometry(0.32, 1, 0.32);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.28,
      metalness: 0.35,
      transparent: true,
      opacity: 0.78,
    });
    const wickGeo = new THREE.CylinderGeometry(0.028, 0.028, 1, 6);
    const wickMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.3,
      metalness: 0.25,
      transparent: true,
      opacity: 0.68,
    });
    disposableGeometries.push(bodyGeo, wickGeo);
    disposableMaterials.push(bodyMat, wickMat);

    const candleBodies = new THREE.InstancedMesh(bodyGeo, bodyMat, candleCount);
    const candleWicks = new THREE.InstancedMesh(wickGeo, wickMat, candleCount);
    candleBodies.frustumCulled = false;
    candleWicks.frustumCulled = false;

    const candleSeeds: CandleSeed[] = [];
    let runningLevel = -1.0;
    for (let i = 0; i < candleCount; i += 1) {
      const t = i / (candleCount - 1);
      const x = THREE.MathUtils.lerp(-17.2, 17.2, t);
      const step = Math.sin(i * 0.72) * 0.62 + Math.cos(i * 1.41) * 0.34;
      const open = runningLevel;
      const close = THREE.MathUtils.clamp(open + step, -2.55, 1.35);
      runningLevel = close;
      const bullish = close >= open;

      candleSeeds.push({
        x,
        baseOpen: open,
        baseClose: close,
        phase: i * 0.43,
        amp: 0.09 + (i % 4) * 0.03,
        bullish,
      });

      _color.setHex(bullish ? 0x00e676 : 0xf43f5e);
      candleBodies.setColorAt(i, _color);
      candleWicks.setColorAt(i, _color);
    }
    if (candleBodies.instanceColor) candleBodies.instanceColor.needsUpdate = true;
    if (candleWicks.instanceColor) candleWicks.instanceColor.needsUpdate = true;
    scene.add(candleBodies);
    scene.add(candleWicks);

    // Subtle pointer parallax target
    let targetCamX = 0;
    let targetCamY = 1.15;
    const handlePointerMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      targetCamX = nx * 0.7;
      targetCamY = 1.15 - ny * 0.3;
    };
    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    let frameId = 0;
    let disposed = false;
    const startTime = performance.now();
    let prevTime = startTime;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext | null;
      if (!gl || typeof gl.fenceSync !== 'function') {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const renderFrame = (renderNow: number) => {
      const delta = Math.min(0.1, (renderNow - prevTime) / 1000);
      prevTime = renderNow;
      const elapsed = (renderNow - startTime) / 1000;

      // Damped subtle camera motion
      camera.position.x = THREE.MathUtils.damp(camera.position.x, targetCamX, 3.2, delta);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, targetCamY, 3.2, delta);
      camera.lookAt(0, -0.65, -2.5);

      // Animate primary glowing ribbon + area curtain
      const ribAttr = ribbonGeo.attributes.position as THREE.BufferAttribute;
      const areaAttr = areaGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < lineCount; i += 1) {
        const y =
          baseWaveValues[i] +
          Math.sin(elapsed * 0.9 + i * 0.28) * 0.16 +
          Math.cos(elapsed * 0.55 - i * 0.15) * 0.09;
        ribAttr.setY(i * 2, y + ribbonThickness * 0.5);
        ribAttr.setY(i * 2 + 1, y - ribbonThickness * 0.5);
        areaAttr.setY(i * 2, y);
      }
      ribAttr.needsUpdate = true;
      areaAttr.needsUpdate = true;

      // Animate secondary emerald ribbon
      const secAttr = secRibbonGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < lineCount; i += 1) {
        const y = secBaseValues[i] + Math.cos(elapsed * 0.75 + i * 0.22) * 0.14;
        secAttr.setY(i * 2, y + 0.032);
        secAttr.setY(i * 2 + 1, y - 0.032);
      }
      secAttr.needsUpdate = true;

      // Animate 3D candlesticks gently breathing & spinning slowly
      for (let i = 0; i < candleCount; i += 1) {
        const seed = candleSeeds[i];
        const drift = Math.sin(elapsed * 1.15 + seed.phase) * seed.amp;
        const bodyCenterY = (seed.baseOpen + seed.baseClose) * 0.5 + drift;
        const bodyHeight = Math.max(
          0.28,
          Math.abs(seed.baseClose - seed.baseOpen) + Math.abs(drift) * 0.5
        );
        const wickHeight = bodyHeight + 0.52;

        _dummy.position.set(seed.x, bodyCenterY, -3.1);
        _dummy.rotation.set(0, elapsed * 0.18 + seed.phase * 0.25, 0);
        _dummy.scale.set(1, bodyHeight, 1);
        _dummy.updateMatrix();
        candleBodies.setMatrixAt(i, _dummy.matrix);

        _dummy.position.set(seed.x, bodyCenterY, -3.1);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(1, wickHeight, 1);
        _dummy.updateMatrix();
        candleWicks.setMatrixAt(i, _dummy.matrix);
      }
      candleBodies.instanceMatrix.needsUpdate = true;
      candleWicks.instanceMatrix.needsUpdate = true;

      renderer.render(scene, camera);
    };

    const handleResize = () => {
      if (!container || disposed) return;
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
      renderFrame(performance.now());
    };
    window.addEventListener('resize', handleResize);
    const resizeObserver =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => handleResize())
        : null;
    resizeObserver?.observe(container);

    const tick = () => {
      if (disposed) return;
      renderFrame(performance.now());
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver?.disconnect();
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      for (const geo of disposableGeometries) geo.dispose();
      for (const mat of disposableMaterials) mat.dispose();
      envTexture.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      ref={mountRef}
      data-testid="three-trading-bg"
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0 bg-[#161b26]"
    />
  );
};
