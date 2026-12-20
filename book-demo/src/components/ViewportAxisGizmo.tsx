/**
 * Authentic Blender 4.x Interactive 3D Viewport Navigation Gizmo:
 *  - Live-rotating SVG XYZ Axis Orientation Orb (Red X / Green Y / Blue Z) synced with Three.js camera
 *  - Click any axis ball (+X / -X / +Y / -Y / +Z / -Z) to snap cleanly to Right/Left/Top/3-4/Front/Back
 *  - Drag directly on the orb to orbit the 3D scene smoothly
 *  - Vertical stack of 4 circular translucent Blender Navigation Buttons directly below the orb:
 *    Frame All (3/4), Focus Selected, Perspective / Orthographic Toggle, Camera Snapshot
 */
import React, { useEffect, useRef, useState } from 'react';
import { Box, Camera, Crosshair, Grid2x2, Hand, Maximize2 } from 'lucide-react';
import { GizmoMode } from '../scene/sceneTypes';
import { CameraAxisView } from '../scene/studio';
import { useBi } from '../studio/i18n';
import { studioController } from '../studio/studioController';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/tooltip';

interface AxisNodeDef {
  id: CameraAxisView;
  vec: [number, number, number];
  positive: boolean;
  label: string;
  color: string;
  darkColor: string;
  tipZh: string;
  tipEn: string;
}

const AXIS_DEFS: AxisNodeDef[] = [
  { id: '+x', vec: [1, 0, 0], positive: true, label: 'X', color: '#e2535c', darkColor: '#6f282d', tipZh: '右侧视图 (+X)', tipEn: 'Right View (+X)' },
  { id: '-x', vec: [-1, 0, 0], positive: false, label: '-X', color: '#e2535c', darkColor: '#6f282d', tipZh: '左侧 / 书脊视图 (-X)', tipEn: 'Left / Spine View (-X)' },
  { id: '+y', vec: [0, 1, 0], positive: true, label: 'Y', color: '#8bc34a', darkColor: '#41611e', tipZh: '顶视图 (+Y)', tipEn: 'Top View (+Y)' },
  { id: '-y', vec: [0, -1, 0], positive: false, label: '3/4', color: '#8bc34a', darkColor: '#41611e', tipZh: '重置 3/4 影棚视图', tipEn: 'Reset 3/4 Studio View' },
  { id: '+z', vec: [0, 0, 1], positive: true, label: 'Z', color: '#4a90e2', darkColor: '#234770', tipZh: '正视图 (+Z)', tipEn: 'Front View (+Z)' },
  { id: '-z', vec: [0, 0, -1], positive: false, label: '-Z', color: '#4a90e2', darkColor: '#234770', tipZh: '背视图 (-Z)', tipEn: 'Back View (-Z)' },
];

interface ProjectedAxis extends AxisNodeDef {
  sx: number;
  sy: number;
  depth: number;
}

const ORB_SIZE = 84;
const CX = ORB_SIZE / 2;
const CY = ORB_SIZE / 2;
const ARM_R = 29;

function rotateByQuatInverse(
  v: [number, number, number],
  q: [number, number, number, number],
): [number, number, number] {
  const ix = -q[0];
  const iy = -q[1];
  const iz = -q[2];
  const iw = q[3];
  const vx = v[0];
  const vy = v[1];
  const vz = v[2];

  const tx = 2 * (iy * vz - iz * vy);
  const ty = 2 * (iz * vx - ix * vz);
  const tz = 2 * (ix * vy - iy * vx);

  return [
    vx + iw * tx + (iy * tz - iz * ty),
    vy + iw * ty + (iz * tx - ix * tz),
    vz + iw * tz + (ix * ty - iy * tx),
  ];
}

function projectAxes(q: [number, number, number, number]): ProjectedAxis[] {
  return AXIS_DEFS.map((def) => {
    const [rx, ry, rz] = rotateByQuatInverse(def.vec, q);
    return {
      ...def,
      sx: CX + rx * ARM_R,
      sy: CY - ry * ARM_R,
      depth: rz,
    };
  }).sort((a, b) => a.depth - b.depth);
}

function NavCircleBtn({
  tooltip,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { tooltip: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" aria-label={tooltip} {...rest}>
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="left">{tooltip}</TooltipContent>
    </Tooltip>
  );
}

export function ViewportAxisGizmo({
  camProjection,
  selectedUid,
  gizmoMode,
}: {
  camProjection: 'perspective' | 'orthographic';
  selectedUid: string | null;
  gizmoMode: GizmoMode;
}) {
  const { t } = useBi();
  const [quat, setQuat] = useState<[number, number, number, number]>(() => {
    return studioController.getCameraQuaternion() ?? [-0.24, 0.2, 0.05, 0.95];
  });
  const [hoveredAxis, setHoveredAxis] = useState<CameraAxisView | null>(null);
  const [isOrbHovered, setIsOrbHovered] = useState(false);

  const svgRef = useRef<SVGSVGElement>(null);
  const lastQuatRef = useRef<[number, number, number, number]>(quat);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, lastX: 0, lastY: 0 });
  const panDragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
  }>({ active: false, moved: false, startX: 0, startY: 0, lastX: 0, lastY: 0 });

  useEffect(() => {
    let rafId = 0;
    const sync = () => {
      rafId = requestAnimationFrame(sync);
      const next = studioController.getCameraQuaternion();
      if (!next) return;
      const prev = lastQuatRef.current;
      if (
        Math.abs(next[0] - prev[0]) > 1e-4 ||
        Math.abs(next[1] - prev[1]) > 1e-4 ||
        Math.abs(next[2] - prev[2]) > 1e-4 ||
        Math.abs(next[3] - prev[3]) > 1e-4
      ) {
        lastQuatRef.current = next;
        setQuat(next);
      }
    };
    rafId = requestAnimationFrame(sync);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const axes = projectAxes(quat);

  const hitTestAxis = (clientX: number, clientY: number): CameraAxisView | null => {
    const svg = svgRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * ORB_SIZE;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * ORB_SIZE;
    // Iterate front-to-back so closer axis wins overlap
    for (let i = axes.length - 1; i >= 0; i--) {
      const a = axes[i];
      const dx = x - a.sx;
      const dy = y - a.sy;
      if (dx * dx + dy * dy <= 11.5 * 11.5) {
        return a.id;
      }
    }
    return null;
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d.active) {
      setHoveredAxis(hitTestAxis(e.clientX, e.clientY));
      return;
    }
    const totalDx = e.clientX - d.startX;
    const totalDy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(totalDx, totalDy) > 4) {
      d.moved = true;
    }
    if (d.moved) {
      const stepX = e.clientX - d.lastX;
      const stepY = e.clientY - d.lastY;
      d.lastX = e.clientX;
      d.lastY = e.clientY;
      studioController.orbitCameraByScreenDelta(stepX, stepY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = dragRef.current;
    if (!d.active) return;
    d.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    if (!d.moved) {
      const hit = hitTestAxis(e.clientX, e.clientY);
      if (hit) {
        studioController.snapCameraAxis(hit);
      } else {
        studioController.snapCameraAxis('-y');
      }
    }
  };

  const handlePanBtnDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    panDragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
    };
  };

  const handlePanBtnMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = panDragRef.current;
    if (!d.active) return;
    if (!d.moved && Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > 3) {
      d.moved = true;
    }
    if (d.moved) {
      const dx = e.clientX - d.lastX;
      const dy = e.clientY - d.lastY;
      d.lastX = e.clientX;
      d.lastY = e.clientY;
      studioController.panCameraByScreenDelta(dx, dy);
    }
  };

  const handlePanBtnUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = panDragRef.current;
    if (!d.active) return;
    d.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    if (!d.moved) {
      studioController.setGizmoMode(gizmoMode === 'pan' ? 'off' : 'pan');
    }
  };

  const activeTip = hoveredAxis ? AXIS_DEFS.find((a) => a.id === hoveredAxis) : null;

  return (
    <div className="bl-nav-cluster" aria-label={t('3D 视角导航球', '3D Viewport Navigation Gizmo')}>
      {/* Live-Rotating Blender 3D XYZ Axis Orb */}
      <div
        className={`bl-axis-orb-wrap${isOrbHovered ? ' hovered' : ''}`}
        title={
          activeTip
            ? t(activeTip.tipZh, activeTip.tipEn)
            : t('拖动旋转视角 · 点击 X/Y/Z 对齐轴向视图', 'Drag to Orbit · Click X/Y/Z for Axis Views')
        }
        onMouseEnter={() => setIsOrbHovered(true)}
        onMouseLeave={() => {
          setIsOrbHovered(false);
          setHoveredAxis(null);
        }}
      >
        <svg
          ref={svgRef}
          className="bl-axis-orb-svg"
          width={ORB_SIZE}
          height={ORB_SIZE}
          viewBox={`0 0 ${ORB_SIZE} ${ORB_SIZE}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        >
          {/* Permanent solid dark circular backdrop */}
          <circle
            cx={CX}
            cy={CY}
            r={39}
            className="bl-axis-halo"
          />

          {/* Depth-sorted 3D axes (back-to-front) */}
          {axes.map((a) => {
            const isHovered = hoveredAxis === a.id;
            const behind = a.depth < -0.15;
            const opacity = isHovered ? 1 : behind ? 0.66 : 0.96;

            if (a.positive) {
              const r = isHovered ? 9.5 : 8.2;
              return (
                <g key={a.id} opacity={opacity} style={{ cursor: 'pointer' }}>
                  <line
                    x1={CX}
                    y1={CY}
                    x2={a.sx}
                    y2={a.sy}
                    stroke={a.color}
                    strokeWidth={isHovered ? 2.4 : 2}
                    strokeLinecap="round"
                  />
                  <circle
                    cx={a.sx}
                    cy={a.sy}
                    r={r}
                    fill={a.color}
                    stroke={isHovered ? '#ffffff' : 'none'}
                    strokeWidth={isHovered ? 1.2 : 0}
                  />
                  <text
                    x={a.sx}
                    y={a.sy + 0.5}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className="bl-axis-label pos"
                  >
                    {a.label}
                  </text>
                </g>
              );
            }

            const r = isHovered ? 8.2 : 6.4;
            return (
              <g key={a.id} opacity={isHovered ? 1 : isOrbHovered ? 0.92 : 0.72} style={{ cursor: 'pointer' }}>
                <circle
                  cx={a.sx}
                  cy={a.sy}
                  r={r}
                  fill={isHovered ? a.color : a.darkColor}
                  stroke={a.color}
                  strokeWidth={1.5}
                />
                {(isHovered || isOrbHovered) && (
                  <text
                    x={a.sx}
                    y={a.sy + 0.5}
                    textAnchor="middle"
                    dominantBaseline="central"
                    className={`bl-axis-label${isHovered ? ' pos' : ' neg'}`}
                  >
                    {a.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Vertical Stack of Circular Translucent Blender Navigation Buttons */}
      <div className="bl-nav-btns">
        <NavCircleBtn
          data-nav-pan="true"
          tooltip={t(
            '平移画面（直接拖住此按钮，或点击切换平移模式 H / 鼠标中键）',
            'Pan View (Drag directly, or click to toggle Pan Mode H / Middle-Mouse)',
          )}
          className={`bl-nav-btn${gizmoMode === 'pan' ? ' active' : ''}`}
          style={{ cursor: 'grab' }}
          onPointerDown={handlePanBtnDown}
          onPointerMove={handlePanBtnMove}
          onPointerUp={handlePanBtnUp}
          onPointerCancel={handlePanBtnUp}
        >
          <Hand size={13} />
        </NavCircleBtn>
        <NavCircleBtn
          id="tb-frame-btn"
          tooltip={t('重置 3/4 视角并居中适配 (F)', 'Reset 3/4 View & Frame All (F)')}
          className="bl-nav-btn"
          onClick={() => studioController.frameStage()}
        >
          <Maximize2 size={13} />
        </NavCircleBtn>
        <NavCircleBtn
          tooltip={t('聚焦选中物体', 'Focus Selected Object')}
          className="bl-nav-btn"
          disabled={!selectedUid}
          onClick={() => studioController.focusSelectedCamera()}
        >
          <Crosshair size={13} />
        </NavCircleBtn>
        <NavCircleBtn
          tooltip={
            camProjection === 'orthographic'
              ? t('当前：正交视图（点击切回透视）', 'Orthographic View (Click for Perspective)')
              : t('当前：透视视图（点击切换正交）', 'Perspective View (Click for Orthographic)')
          }
          data-projection-toggle={camProjection}
          className={`bl-nav-btn${camProjection === 'orthographic' ? ' active' : ''}`}
          onClick={() =>
            studioController.updateCamera({
              projection: camProjection === 'orthographic' ? 'perspective' : 'orthographic',
            })
          }
        >
          {camProjection === 'orthographic' ? <Grid2x2 size={13} /> : <Box size={13} />}
        </NavCircleBtn>
        <NavCircleBtn
          tooltip={t('拍摄相机视角快照', 'Capture Camera Snapshot')}
          className="bl-nav-btn"
          onClick={() => {
            studioController.captureSnapshot();
            studioController.setTopRightTab('snapshots');
          }}
        >
          <Camera size={13} />
        </NavCircleBtn>
      </div>
    </div>
  );
}
