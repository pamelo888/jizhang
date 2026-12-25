import { PRESET_NAMES } from '../db/presets'
import type { Category } from '../db/types'
import { EN } from './en'
import { t } from './t'

/** 画面上的分类名字：没改过名的预设分类跟着界面语言，用户自己取的名字照原样。 */
export function categoryName({ id, name }: Pick<Category, 'id' | 'name'>): string {
  const preset = PRESET_NAMES.get(id)
  return preset !== undefined && preset === name ? t(preset) : name
}

/** 要存进账本的名字：预设分类填的是原本名字的任何一种语言时，都存成中文，才会继续跟着语言变。 */
export function nameToStore(id: string, typed: string): string {
  const preset = PRESET_NAMES.get(id)
  return preset !== undefined && EN[preset] === typed ? preset : typed
}
