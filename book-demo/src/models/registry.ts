/**
 * Unified Master Registry uniting all openMockup model & scene categories (49 interactive parametric,
 * external-import, and scene-light models).
 */
import { BOOK_MODEL_SPECS } from './bookAdapter';
import { BOX_MODEL_SPECS } from './boxes';
import { CAD_MODEL_SPECS } from './cadAndShrinkWrap';
import { DEVICE_MODEL_SPECS } from './devices';
import { EMBEDDED_MODEL_SPEC } from './embeddedModel';
import { EXTRA_GENERATOR_SPECS } from './extraGenerators';
import { FLEXIBLE_MODEL_SPECS } from './flexibles';
import { FOOD_MODEL_SPECS } from './food';
import { SCENE_LIGHT_SPECS } from './lightNodes';
import { MEDIA_MODEL_SPECS, PRIMITIVE_MODEL_SPECS } from './mediaAndPrimitives';
import { PAPER_SHEET_MODEL_SPEC } from './paperSheet';
import { PHARMA_MODEL_SPECS } from './pharma';
import { PIN_BADGE_MODEL_SPEC } from './pinBadge';
import { STATIONERY_MODEL_SPECS } from './stationeryAndBinders';
import { TOTE_BAG_FLAT_MODEL_SPEC, TOTE_BAG_MODEL_SPEC } from './toteBag';
import { MODEL_CATEGORIES, ModelCategoryId, ModelSpec } from './types';

export { MODEL_CATEGORIES };
export type { ModelCategoryId, ModelSpec };

export const ALL_MODELS: ModelSpec[] = [
  ...BOOK_MODEL_SPECS,
  PAPER_SHEET_MODEL_SPEC,
  EMBEDDED_MODEL_SPEC,
  ...SCENE_LIGHT_SPECS,
  ...BOX_MODEL_SPECS,
  TOTE_BAG_MODEL_SPEC,
  TOTE_BAG_FLAT_MODEL_SPEC,
  ...FLEXIBLE_MODEL_SPECS,
  ...PHARMA_MODEL_SPECS,
  ...FOOD_MODEL_SPECS,
  ...CAD_MODEL_SPECS,
  ...EXTRA_GENERATOR_SPECS,
  ...STATIONERY_MODEL_SPECS,
  ...DEVICE_MODEL_SPECS,
  PIN_BADGE_MODEL_SPEC,
  ...MEDIA_MODEL_SPECS,
  ...PRIMITIVE_MODEL_SPECS,
];

export function getModelsByCategory(category: ModelCategoryId): ModelSpec[] {
  return ALL_MODELS.filter((m) => m.category === category);
}

export function getModelById(id: string): ModelSpec {
  return ALL_MODELS.find((m) => m.id === id) ?? ALL_MODELS[0];
}
