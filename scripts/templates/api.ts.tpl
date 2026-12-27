import { invoke } from '@tauri-apps/api/core'
import { preview } from '../../shared/desktop'
import type { Summary } from './types'

export async function summarize(text: string): Promise<Summary> {
  return preview ? [...text].length : invoke<Summary>('summarize_{{slug}}', { text })
}
