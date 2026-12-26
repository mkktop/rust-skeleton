import { call, preview } from '../../shared/desktop'

export interface TextReport {
  lineCount: number
  charCount: number
}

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
