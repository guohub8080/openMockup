/**
 * Dedicated Mobile Render Stage (`Studio HD` | `GPU Path Trace` | `Blender`):
 * Keeps buttons non-wrapping with generous touch hit areas and delegates detailed
 * engine settings to the slide-up mobile bottom sheet.
 */
import { useEffect, useRef } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useSelector } from '@tanstack/react-store';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FolderDown,
  Package,
  Play,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react';
import { BlenderBridgeMode, queryLocalBlenderStatus } from '../../render/blenderBridge';
import { useBi } from '../../studio/i18n';
import { studioController } from '../../studio/studioController';
import { StudioMode, studioStore } from '../../studio/studioStore';

export function MobileRenderStage({
  mode,
  settingsOpen,
  onOpenSettings,
}: {
  mode: StudioMode;
  settingsOpen: boolean;
  onOpenSettings: () => void;
}) {
  const { t } = useBi();
  const photoCanvasRef = useRef<HTMLCanvasElement>(null);
  const photoFrameRef = useRef<HTMLDivElement>(null);

  const photoSettings = useSelector(studioStore, (s) => s.photoSettings);
  const photoProgress = useSelector(studioStore, (s) => s.photoProgress);
  const photoStatusText = useSelector(studioStore, (s) => s.photoStatusText);
  const blenderSettings = useSelector(studioStore, (s) => s.blenderSettings);
  const blenderResult = useSelector(studioStore, (s) => s.blenderResult);
  const blenderSummary = useSelector(studioStore, (s) => s.blenderSummary);

  useEffect(() => {
    if (photoCanvasRef.current && photoFrameRef.current) {
      studioController.mountPhotoCanvas(photoCanvasRef.current, photoFrameRef.current);
    }
  }, []);

  const blenderStatusQuery = useQuery({
    queryKey: ['blender-status', blenderSettings.customBlenderPath],
    queryFn: () => queryLocalBlenderStatus(blenderSettings.customBlenderPath),
    enabled: mode === 'blender',
    staleTime: 15_000,
  });

  const blenderActionMutation = useMutation({
    mutationFn: (actionMode: BlenderBridgeMode) => studioController.invokeLocalBlender(actionMode),
  });

  const blenderZipMutation = useMutation({
    mutationFn: () => studioController.downloadBlenderZip(),
  });

  const photoPct = photoProgress
    ? Math.min(100, Math.round((photoProgress.sample / Math.max(1, photoProgress.totalSamples)) * 100))
    : 0;

  return (
    <>
      {/* Studio HD & Browser GPU Path Trace Stage */}
      <div className={`om-m-render-stage${mode !== 'photo' ? ' hidden' : ''}`} id="mobile-photo-stage">
        <div className="om-m-render-preview">
          <div
            ref={photoFrameRef}
            className={`photo-canvas-frame${photoSettings.backdrop === 'transparent' ? ' checkerboard' : ''}`}
            id="photo-canvas-frame"
          >
            <canvas ref={photoCanvasRef} id="photo-canvas" />
          </div>
        </div>

        {!settingsOpen && (
          <div className="om-m-render-footer">
            <div className="photo-prog-track">
              <div
                className={`photo-prog-fill${photoProgress?.done ? ' done' : ''}`}
                style={{ width: `${Math.max(photoProgress ? 2 : 0, photoPct)}%` }}
              />
            </div>
            <div className="om-m-render-status">
              <span className="om-m-render-status-text">{photoStatusText}</span>
              <span>{photoProgress ? `${photoPct}%` : ''}</span>
            </div>
            <div className="om-m-render-actions">
              <button
                type="button"
                className="om-m-action-btn primary"
                onClick={() => studioController.startPhotoRender()}
              >
                <RefreshCw size={15} />
                <span>{t('重新渲染', 'Re-Render')}</span>
              </button>
              <button
                type="button"
                className="om-m-action-btn accent"
                onClick={() => studioController.downloadPhotoPng()}
              >
                <Download size={15} />
                <span>{t('保存 PNG', 'Save PNG')}</span>
              </button>
              <button
                type="button"
                className="om-m-action-btn"
                aria-label={t('渲染参数', 'Render Settings')}
                onClick={onOpenSettings}
              >
                <SlidersHorizontal size={16} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Blender Bridge Stage */}
      <div className={`om-m-render-stage${mode !== 'blender' ? ' hidden' : ''}`} id="mobile-blender-stage">
        <div className="om-m-blender-scroll">
          <div className="blender-card-title">
            {t('Blender Cycles / EEVEE 渲染桥', 'Blender Cycles / EEVEE Bridge')}
          </div>
          <div className="blender-card-sub">{blenderSummary}</div>

          <div
            className={`blender-status-banner ${
              blenderActionMutation.isPending
                ? ''
                : blenderStatusQuery.data?.installed
                  ? 'ok'
                  : blenderStatusQuery.isFetched
                    ? 'warn'
                    : ''
            }`}
          >
            {blenderActionMutation.isPending ? (
              <span>{t('正在运行 Blender 渲染...', 'Running Blender render...')}</span>
            ) : blenderStatusQuery.data?.installed ? (
              <span className="bl-banner-inline">
                <CheckCircle2 size={14} />
                <strong>{blenderStatusQuery.data.version}</strong>
              </span>
            ) : (
              <span className="bl-banner-inline">
                <AlertTriangle size={14} />
                <span>
                  {t(
                    '移动端可随时导出完整 .zip 工程包（GLB + 参数 JSON + Python 脚本）到电脑用 Blender 渲染。',
                    'Export a self-contained .zip bundle (GLB + params + Python script) to render in desktop Blender.',
                  )}
                </span>
              </span>
            )}
          </div>

          <div className="om-m-blender-grid">
            <button
              type="button"
              className="om-m-action-btn accent"
              disabled={blenderZipMutation.isPending}
              onClick={() => blenderZipMutation.mutate()}
            >
              <Package size={15} />
              <span>{t('导出工程包', 'Export .zip')}</span>
            </button>
            <button
              type="button"
              className="om-m-action-btn"
              onClick={onOpenSettings}
            >
              <SlidersHorizontal size={15} />
              <span>{t('切换引擎/参数', 'Engine & Opts')}</span>
            </button>
            <button
              type="button"
              className="om-m-action-btn primary"
              disabled={blenderActionMutation.isPending}
              onClick={() => blenderActionMutation.mutate('render')}
            >
              <Play size={15} />
              <span>{t('本机光追', 'Local Render')}</span>
            </button>
            <button
              type="button"
              className="om-m-action-btn"
              disabled={blenderActionMutation.isPending}
              onClick={() => blenderActionMutation.mutate('open-gui')}
            >
              <ExternalLink size={15} />
              <span>{t('打开界面', 'Open GUI')}</span>
            </button>
          </div>

          {blenderResult?.ok && blenderResult.imageDataUrl && (
            <div
              className={`blender-img-wrap${blenderSettings.backdrop === 'transparent' ? ' checkerboard' : ''}`}
              style={{ borderRadius: 12, overflow: 'hidden' }}
            >
              <img src={blenderResult.imageDataUrl} alt="Blender Render" style={{ width: '100%' }} />
            </div>
          )}

          {blenderResult && !blenderResult.ok && (
            <div className="dcc-notice dcc-notice-warn">
              {blenderResult.error || t('Blender 操作未能完成', 'Blender operation did not complete')}
            </div>
          )}

          <button
            type="button"
            className="om-m-action-btn"
            disabled={blenderActionMutation.isPending}
            onClick={() => blenderActionMutation.mutate('save-bundle')}
          >
            <FolderDown size={15} />
            <span>{t('保存到本机目录', 'Save Local Bundle')}</span>
          </button>
        </div>
      </div>
    </>
  );
}
