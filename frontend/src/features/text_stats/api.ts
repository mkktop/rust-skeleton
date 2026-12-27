import { call, preview } from '../../shared/desktop'

import type { TextReport } from '../../shared/contracts'
export type { TextReport } from '../../shared/contracts'
export async function analyzeText(text: string): Promise<TextReport> {
  if (preview) {
    // Browser development only. Keep the preview aligned with str::lines().
    return {
      lineCount: text.split('\n').length - Number(text.endsWith('\n') || !text),
      charCount: Array.from(text).length,
    }
  }

  return call<TextReport>('analyze_text', { text })
}
