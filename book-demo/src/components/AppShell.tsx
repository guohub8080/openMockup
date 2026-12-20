/**
 * Root Authentic Blender 4.x Dark Workspace Shell wired to `@tanstack/react-router` & `@tanstack/react-store`:
 *  - Row 1 (32px): Single-row Blender Topbar (File/Edit/Add/Tools/Window + Clean 2-Mode Switch: Edit | Render + ZH/EN)
 *  - Main Workspace:
 *      - Left/Center (`flex: 1`): Full-height 3D Viewport (Edit mode) or Studio Render Stage (Render mode)
 *      - Right Column (resizable):
 *          - Edit Mode: Outliner/Assets/Snapshots (top) + 8-Icon Properties Editor (bottom)
 *          - Render Mode: Unified 3-Engine Render Sidebar (Studio HD | GPU Path Trace | Blender Cycles)
 */
import { useEffect, useRef } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { useSelector } from '@tanstack/react-store';
import { GizmoMode } from '../scene/sceneTypes';
import { studioController } from '../studio/studioController';
import {
  LeftPanelTab,
  RightPanelTab,
  StudioModalTab,
  StudioMode,
  studioStore,
} from '../studio/studioStore';
import { RightDock } from './RightDock';
import { StudioModals } from './StudioModals';
import { TopToolbar } from './TopToolbar';
import { ViewportStage } from './ViewportStage';
import { DccSplitter } from './ui/DccControls';
import { TooltipProvider } from './ui/tooltip';

export function AppShell() {
  const search = useSearch({ from: '__root__' });
  const navigate = useNavigate();

  const mode = search.mode;
  const rightTab = search.right;
  const activeModal = search.modal;

  const rightDockOpen = useSelector(studioStore, (s) => s.rightDockOpen);
  const rightWidth = useSelector(studioStore, (s) => s.rightWidth);
  const lang = useSelector(studioStore, (s) => s.lang);
  const statusToast = useSelector(studioStore, (s) => s.statusToast);
  const lastRenderModeRef = useRef<'photo' | 'blender'>('photo');
  const spacePrevGizmoRef = useRef<GizmoMode | null>(null);

  const patchSearch = (patch: Partial<typeof search>) => {
    void navigate({
      to: '/',
      search: (prev) => ({
        mode: prev.mode ?? 'preview',
        left: prev.left ?? 'shapes',
        right: prev.right ?? 'shape',
        modal: prev.modal,
        ...patch,
      }),
      replace: false,
    });
  };

  useEffect(() => {
    studioController.setRouterHooks({
      getMode: () => mode,
      setMode: (nextMode: StudioMode) => patchSearch({ mode: nextMode }),
      setLeftTab: (nextLeft: LeftPanelTab) => patchSearch({ left: nextLeft }),
      setRightTab: (nextRight: RightPanelTab) => patchSearch({ right: nextRight }),
      openModal: (nextModal: StudioModalTab | undefined) => patchSearch({ modal: nextModal }),
    });
  }, [mode, rightTab, activeModal]);

  useEffect(() => {
    if (mode === 'photo' || mode === 'blender') {
      lastRenderModeRef.current = mode;
    }
    studioController.onModeChanged(mode);
  }, [mode]);

  useEffect(() => {
    document.documentElement.dataset.theme = 'dark';
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title =
      lang === 'zh'
        ? 'openMockup — 参数化 3D 样机工作室'
        : 'openMockup — Parametric 3D Mockup Studio';
  }, [lang]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      const inTextField = tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA';
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();

      if (e.key === 'Escape' && activeModal && !studioStore.state.queueRunning) {
        patchSearch({ modal: undefined });
        return;
      }

      if (mod && k === 's') {
        e.preventDefault();
        studioController.saveProject();
        return;
      }

      if (mode !== 'preview' || inTextField) return;

      if (mod && k === 'z') {
        e.preventDefault();
        if (e.shiftKey) studioController.redo();
        else studioController.undo();
        return;
      }
      if (mod && k === 'y') {
        e.preventDefault();
        studioController.redo();
        return;
      }
      if (mod) return;

      if (k === 'q') studioController.setGizmoMode('off');
      else if (k === 'h') {
        const cur = studioStore.state.gizmoMode;
        studioController.setGizmoMode(cur === 'pan' ? 'off' : 'pan');
      } else if (e.code === 'Space' && !e.repeat && tag !== 'BUTTON') {
        e.preventDefault();
        const cur = studioStore.state.gizmoMode;
        if (cur !== 'pan') {
          spacePrevGizmoRef.current = cur;
          studioController.setGizmoMode('pan');
        }
      } else if (k === 'w') studioController.setGizmoMode('translate');
      else if (k === 'e') studioController.setGizmoMode('rotate');
      else if (k === 'r') studioController.setGizmoMode('scale');
      else if (k === 'f') studioController.frameStage();
      else if (k === 't') studioController.setToolShelfOpen(!studioStore.state.toolShelfOpen);
      else if (k === 'b') {
        const cur = studioStore.state;
        studioController.setBottomDockOpen(!(cur.bottomDockOpen && cur.bottomTab === 'blueprint'), 'blueprint');
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && studioStore.state.selectedUid) {
        e.preventDefault();
        studioController.deleteItem(studioStore.state.selectedUid);
      }
    };

    const restoreSpacePan = () => {
      if (spacePrevGizmoRef.current !== null) {
        const prev = spacePrevGizmoRef.current;
        spacePrevGizmoRef.current = null;
        if (studioStore.state.gizmoMode === 'pan') {
          studioController.setGizmoMode(prev);
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        restoreSpacePan();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', restoreSpacePan);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', restoreSpacePan);
    };
  }, [mode, activeModal]);

  return (
    <TooltipProvider delayDuration={200} skipDelayDuration={80}>
      <div className="app-shell" data-theme="dark">
        <TopToolbar
          mode={mode}
          onEnterEdit={() => patchSearch({ mode: 'preview' })}
          onEnterRender={() => patchSearch({ mode: lastRenderModeRef.current })}
          onOpenModal={(tab) => patchSearch({ modal: tab })}
        />

        <div className="workspace bl-workspace">
          <ViewportStage
            mode={mode}
            onBackToPreview={() => patchSearch({ mode: 'preview' })}
          />

          {rightDockOpen && (
            <>
              <DccSplitter
                direction="vertical"
                onDelta={(dx) => {
                  const maxRight = Math.max(296, Math.min(480, window.innerWidth - 420));
                  const next = Math.max(296, Math.min(maxRight, studioStore.state.rightWidth - dx));
                  studioController.setDockSizes({ rightWidth: next });
                }}
              />
              <RightDock
                mode={mode}
                activeTab={rightTab}
                width={rightWidth}
                onSelectTab={(t) => patchSearch({ right: t })}
                onOpenModal={(tab) => patchSearch({ modal: tab })}
                onSetMode={(nextMode) => patchSearch({ mode: nextMode })}
              />
            </>
          )}
          {statusToast && (
            <div className={`bl-floating-toast bl-toast-${statusToast.kind}`} role="status">
              {statusToast.text}
            </div>
          )}
        </div>

        <StudioModals
          activeTab={activeModal}
          onSelectTab={(tab) => patchSearch({ modal: tab })}
          onClose={() => patchSearch({ modal: undefined })}
        />
      </div>
    </TooltipProvider>
  );
}
