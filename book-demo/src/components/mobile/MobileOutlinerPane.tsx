/**
 * Touch-First Scene Outliner Pane for Mobile Studio.
 * Uses spacious 48px touch rows (independent of Desktop's 26px virtualized tree).
 */
import { useSelector } from '@tanstack/react-store';
import { Box, Copy, Eye, EyeOff, Lightbulb, Plus, Trash2 } from 'lucide-react';
import { isLightModelId } from '../../scene/sceneTypes';
import { localizeItemName, useBi } from '../../studio/i18n';
import { studioController } from '../../studio/studioController';
import { studioStore } from '../../studio/studioStore';

export function MobileOutlinerPane({ onAddModel }: { onAddModel: () => void }) {
  const { lang, t } = useBi();
  const items = useSelector(studioStore, (s) => s.sceneItems);
  const selectedUid = useSelector(studioStore, (s) => s.selectedUid);
  const multiSelected = useSelector(studioStore, (s) => s.multiSelectedUids);

  return (
    <div className="om-m-outliner">
      <div className="om-m-outliner-bar">
        <span className="om-m-outliner-meta">
          {t(`场景物体 · ${items.length} 项`, `Scene Objects · ${items.length}`)}
        </span>
        <button type="button" className="om-m-sheet-btn primary" onClick={onAddModel}>
          <Plus size={14} />
          <span>{t('添加模型', 'Add Model')}</span>
        </button>
      </div>

      {items.length === 0 ? (
        <div className="om-m-outliner-empty">
          {t('当前场景为空，点右上角「添加模型」放入样机。', 'Scene is empty. Tap Add Model to insert a mockup.')}
        </div>
      ) : (
        <div className="om-m-outliner-list">
          {items.map((item) => {
            const isSelected = item.uid === selectedUid || multiSelected.includes(item.uid);
            const isLight = isLightModelId(item.modelId);
            return (
              <div
                key={item.uid}
                className={`om-m-outliner-row${isSelected ? ' selected' : ''}${item.visible ? '' : ' dimmed'}`}
                data-item-uid={item.uid}
                onClick={() => studioController.selectItem(item.uid, false)}
              >
                <span className={`om-m-outliner-ic${isLight ? ' light' : ' mesh'}`}>
                  {isLight ? <Lightbulb size={15} /> : <Box size={15} />}
                </span>
                <span className="om-m-outliner-name">{localizeItemName(item, lang)}</span>
                <div className="om-m-outliner-acts">
                  <button
                    type="button"
                    className="om-m-sel-act"
                    aria-label={t('复制', 'Duplicate')}
                    onClick={(e) => {
                      e.stopPropagation();
                      studioController.duplicateItem(item.uid);
                    }}
                  >
                    <Copy size={14} />
                  </button>
                  <button
                    type="button"
                    className="om-m-sel-act"
                    aria-label={item.visible ? t('隐藏', 'Hide') : t('显示', 'Show')}
                    onClick={(e) => {
                      e.stopPropagation();
                      studioController.toggleVisibility(item.uid);
                    }}
                  >
                    {item.visible ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                  <button
                    type="button"
                    className="om-m-sel-act del"
                    aria-label={t('删除', 'Delete')}
                    onClick={(e) => {
                      e.stopPropagation();
                      studioController.deleteItem(item.uid);
                    }}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
