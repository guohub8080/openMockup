/**
 * Surface Decals System.
 *
 * Projects arbitrary transparent PNG/SVG logos & stickers directly onto any 3D mesh surface via
 * Three.js `DecalGeometry` in item-local coordinates, so decals ride cleanly with BasicNode
 * transforms and export seamlessly into Photo Render and Blender `.glb`!
 */
import * as THREE from 'three';
import { DecalGeometry } from 'three/examples/jsm/geometries/DecalGeometry.js';
import { getOrCreateArtworkTexture, loadArtworkFile } from './artworkManager';
import { ItemArtworkEntry, SurfaceDecalSpec } from './sceneTypes';

/** Decode any decal image preserving full alpha transparency (unlike opaque cover substrate fill!) */
export function loadDecalImageFile(file: File): Promise<ItemArtworkEntry> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Failed to read decal image: ${file.name}`));
    reader.onload = () => {
      const rawUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const natW = Math.max(1, img.naturalWidth || img.width || 512);
        const natH = Math.max(1, img.naturalHeight || img.height || 512);
        const scale = Math.min(1, 1024 / Math.max(natW, natH));
        const outW = Math.max(1, Math.round(natW * scale));
        const outH = Math.max(1, Math.round(natH * scale));
        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d')!;
        ctx.clearRect(0, 0, outW, outH);
        ctx.drawImage(img, 0, 0, outW, outH);
        const dataUrl = canvas.toDataURL('image/png');
        // Warm texture cache synchronously so WebGL2 never binds an uninitialized texture
        getOrCreateArtworkTexture(dataUrl);
        resolve({ dataUrl, filename: file.name, width: natW, height: natH });
      };
      img.onerror = () => reject(new Error(`Invalid decal image: ${file.name}`));
      img.src = rawUrl;
    };
    reader.readAsDataURL(file);
  });
}

/** Synthesize a crisp transparent circular gold foil "LIMITED EDITION" seal sticker for 1-click Decal testing */
export function createBuiltInSampleDecal(): ItemArtworkEntry {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;

  // Scalloped metallic gold foil seal
  ctx.beginPath();
  const teeth = 28;
  for (let i = 0; i <= teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? 236 : 214;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  const grad = ctx.createLinearGradient(40, 40, size - 40, size - 40);
  grad.addColorStop(0, '#f5d061');
  grad.addColorStop(0.5, '#d99b26');
  grad.addColorStop(1, '#f3ca52');
  ctx.fillStyle = grad;
  ctx.fill();

  // Inner dark crimson ring
  ctx.beginPath();
  ctx.arc(cx, cy, 178, 0, Math.PI * 2);
  ctx.fillStyle = '#8f1d2c';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#fde68a';
  ctx.stroke();

  // Crisp gold badge typography
  ctx.fillStyle = '#fef3c7';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 42px Inter, Arial, sans-serif';
  ctx.fillText('LIMITED', cx, cy - 34);
  ctx.font = 'bold 54px Georgia, serif';
  ctx.fillText('EDITION', cx, cy + 20);
  ctx.font = 'bold 26px Inter, Arial, sans-serif';
  ctx.fillStyle = '#fcd34d';
  ctx.fillText('★ STUDIO SEAL ★', cx, cy + 82);

  const dataUrl = canvas.toDataURL('image/png');
  return {
    dataUrl,
    filename: 'gold-seal-decal.png',
    width: size,
    height: size,
  };
}

/** Compute local decal position + normal-aligned Euler orientation from a 3D surface raycast hit */
export function buildDecalSpecFromLocalHit(
  localPoint: THREE.Vector3,
  localNormal: THREE.Vector3,
  entry: ItemArtworkEntry,
  suggestedWidth = 4.5,
): SurfaceDecalSpec {
  const n = localNormal.clone().normalize();
  const up = Math.abs(n.y) > 0.96 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  const m = new THREE.Matrix4().lookAt(localPoint.clone().add(n), localPoint, up);
  const euler = new THREE.Euler().setFromRotationMatrix(m, 'XYZ');
  const aspect = entry.width / Math.max(1, entry.height);
  const width = Math.max(0.8, Math.round(suggestedWidth * 10) / 10);
  const height = Math.max(0.8, Math.round((width / Math.max(0.2, aspect)) * 10) / 10);

  return {
    id: `decal-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    filename: entry.filename,
    dataUrl: entry.dataUrl,
    position: [
      Math.round(localPoint.x * 100) / 100,
      Math.round(localPoint.y * 100) / 100,
      Math.round(localPoint.z * 100) / 100,
    ],
    rotation: [
      Math.round(THREE.MathUtils.radToDeg(euler.x) * 10) / 10,
      Math.round(THREE.MathUtils.radToDeg(euler.y) * 10) / 10,
      Math.round(THREE.MathUtils.radToDeg(euler.z) * 10) / 10,
    ],
    width,
    height,
    depth: Math.max(1.2, Math.min(width, height) * 0.8),
    opacity: 1.0,
    roughness: 0.35,
    visible: true,
  };
}

/**
 * Project all visible `SurfaceDecalSpec`s onto `contentGroup` in local coordinates,
 * returning the decal overlay group and newly created materials for automatic GPU disposal!
 */
export function buildDecalsOverlayGroup(
  contentGroup: THREE.Group,
  decals: SurfaceDecalSpec[],
  onTextureReady?: () => void,
): { decalGroup: THREE.Group; disposables: THREE.Material[] } {
  const decalGroup = new THREE.Group();
  decalGroup.name = 'SurfaceDecalsOverlay';
  const disposables: THREE.Material[] = [];

  const visibleDecals = (decals ?? []).filter((d) => d.visible && d.dataUrl);
  if (visibleDecals.length === 0) {
    return { decalGroup, disposables };
  }

  // Gather candidate target meshes in contentGroup local space
  contentGroup.updateMatrixWorld(true);
  const meshes: THREE.Mesh[] = [];
  contentGroup.traverse((obj) => {
    if (
      (obj as THREE.Mesh).isMesh &&
      !obj.userData.isLightHelper &&
      !obj.userData.isLightBulb &&
      !obj.userData.isSurfaceDecal &&
      (obj as THREE.Mesh).geometry
    ) {
      meshes.push(obj as THREE.Mesh);
    }
  });
  if (meshes.length === 0) {
    return { decalGroup, disposables };
  }

  // Temporarily ensure contentGroup's own world matrix is identity so DecalGeometry computes purely local coords
  const savedParent = contentGroup.parent;
  if (savedParent) savedParent.remove(contentGroup);
  contentGroup.updateMatrixWorld(true);

  try {
    for (const d of visibleDecals) {
      const pos = new THREE.Vector3(d.position[0], d.position[1], d.position[2]);
      const orient = new THREE.Euler(
        THREE.MathUtils.degToRad(d.rotation[0]),
        THREE.MathUtils.degToRad(d.rotation[1]),
        THREE.MathUtils.degToRad(d.rotation[2]),
        'XYZ',
      );
      const size = new THREE.Vector3(
        Math.max(0.2, d.width),
        Math.max(0.2, d.height),
        Math.max(0.4, d.depth),
      );

      const projBox = new THREE.Box3().setFromCenterAndSize(
        pos,
        new THREE.Vector3(size.x * 1.6, size.y * 1.6, size.z * 1.6),
      );

      const tex = getOrCreateArtworkTexture(d.dataUrl, onTextureReady);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        opacity: Math.max(0.05, Math.min(1, d.opacity)),
        roughness: Math.max(0, Math.min(1, d.roughness)),
        metalness: 0.08,
        depthTest: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      disposables.push(mat);

      let emittedAny = false;
      for (const targetMesh of meshes) {
        targetMesh.geometry.computeBoundingBox();
        const mBox = targetMesh.geometry.boundingBox?.clone().applyMatrix4(targetMesh.matrixWorld);
        if (mBox && !mBox.intersectsBox(projBox)) continue;

        try {
          const dGeo = new DecalGeometry(targetMesh, pos, orient, size);
          const vCount = dGeo.getAttribute('position')?.count ?? 0;
          if (vCount > 0) {
            const dMesh = new THREE.Mesh(dGeo, mat);
            dMesh.name = `Decal_${d.filename}`;
            dMesh.userData.isSurfaceDecal = true;
            dMesh.renderOrder = 2;
            dMesh.castShadow = false;
            dMesh.receiveShadow = true;
            decalGroup.add(dMesh);
            emittedAny = true;
          } else {
            dGeo.dispose();
          }
        } catch {
          // Skip non-indexed or degenerate submesh
        }
      }

      // Fallback: if user dragged decal slightly off surface, show a crisp floating sticker quad at projector plane
      if (!emittedAny) {
        const quad = new THREE.Mesh(new THREE.PlaneGeometry(size.x, size.y), mat);
        quad.position.copy(pos);
        quad.rotation.copy(orient);
        quad.userData.isSurfaceDecal = true;
        decalGroup.add(quad);
      }
    }
  } finally {
    if (savedParent) {
      savedParent.add(contentGroup);
      savedParent.updateMatrixWorld(true);
    }
  }

  return { decalGroup, disposables };
}

/** Convenience helper to build a default front-facing decal on the center-front of an item bounding box */
export function buildDefaultFrontDecal(
  contentGroup: THREE.Group,
  entry: ItemArtworkEntry,
): SurfaceDecalSpec {
  contentGroup.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(contentGroup);
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);
  const pt = new THREE.Vector3(center.x, center.y + size.y * 0.08, box.max.z);
  const n = new THREE.Vector3(0, 0, 1);
  const w = Math.max(2.2, Math.min(8.0, Math.min(size.x, size.y) * 0.36));
  return buildDecalSpecFromLocalHit(pt, n, entry, w);
}

export { loadArtworkFile };
