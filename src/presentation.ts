/**
 * Shared (Host + Client) pure helpers for the layered title presentation.
 *
 * The platform's caption (`Entry.title`) is never trimmed or rewritten. What
 * the board shows is a derived headline:
 *   1. an AI-derived short headline + summary when one is ready and current;
 *   2. otherwise a deterministic short fallback cut from the caption.
 * The full caption stays available in the detail view.
 *
 * This file must stay free of Node and browser APIs: both tsconfigs import it.
 */

import type { EntryPresentation } from './types.js'

/** Captions at or above this cleaned length are eligible for AI extraction. */
export const AUTO_PRESENTATION_MIN_CHARS = 30
export const MAX_HEADLINE_CHARS = 24
export const MAX_SUMMARY_CHARS = 120
export const MAX_PRESENTATION_CAPTION_CHARS = 4000
export const EMPTY_TITLE = '待识别视频'

export interface PresentationCarrier {
  title?: string
  presentation?: EntryPresentation
}

export function textLength(value: string | undefined): number {
  return Array.from(typeof value === 'string' ? value : '').length
}

/**
 * Clean a platform caption for display only: strip URLs, @mentions, hashtag
 * tokens and collapse whitespace. Never use the result to overwrite the raw
 * caption.
 */
export function cleanCaptionForHeadline(raw: string | undefined): string {
  if (typeof raw !== 'string') return ''
  let text = raw.replace(/[\u200B-\u200D\uFEFF]/g, '')
  text = text.replace(/https?:\/\/\S+/gi, ' ').replace(/\bwww\.\S+/gi, ' ')
  text = text.replace(/(^|\s)@[^\s@]+/gu, ' ')
  text = text.replace(/(^|\s)[#＃][^\s#＃]+/gu, ' ')
  return text.replace(/\s+/g, ' ').trim()
}

function stripHeadlineEnding(value: string): string {
  return value.replace(/[\s，,。.!！?？；;：:、—–\-]+$/u, '').trim()
}

/**
 * Deterministic short title used while there is no current AI result. It
 * prefers the first sentence/clause and never returns an empty string.
 */
export function fallbackHeadline(raw: string | undefined): string {
  const cleaned = cleanCaptionForHeadline(raw)
  if (cleaned === '') return EMPTY_TITLE
  const chars = Array.from(cleaned)
  if (chars.length <= MAX_HEADLINE_CHARS) return cleaned

  const firstSentence = cleaned.split(/[。！？!?；;\n]/u)[0]?.trim() ?? ''
  const sentenceChars = Array.from(firstSentence)
  if (sentenceChars.length >= 4 && sentenceChars.length <= MAX_HEADLINE_CHARS) {
    const strip = stripHeadlineEnding(firstSentence)
    if (strip !== '') return strip
  }

  // Prefer the first natural clause boundary after a minimum length. This
  // turns a long caption like "如何搭建 AI 一人公司 上一条讲了…" into
  // "如何搭建 AI 一人公司" instead of cutting through a phrase.
  const limit = MAX_HEADLINE_CHARS
  const minBreak = Math.min(10, Math.max(4, Math.floor(limit / 2)))
  for (let i = minBreak; i < limit; i += 1) {
    const ch = chars[i]
    if (ch !== undefined && /[\s，,。.!！?？；;：:、—–\-]/u.test(ch)) {
      const clause = stripHeadlineEnding(chars.slice(0, i).join(''))
      if (clause !== '' && textLength(clause) >= 4) return clause
    }
  }
  const cut = stripHeadlineEnding(chars.slice(0, limit - 1).join(''))
  return `${cut === '' ? chars.slice(0, limit - 1).join('') : cut}…`
}

/** True when the caption is long enough to justify one model call. */
export function needsPresentation(raw: string | undefined): boolean {
  return textLength(cleanCaptionForHeadline(raw)) > AUTO_PRESENTATION_MIN_CHARS
}

/** Compact, non-cryptographic fingerprint used only for staleness checks. */
export function titleFingerprint(raw: string | undefined): string {
  const value = typeof raw === 'string' ? raw.trim() : ''
  let hash = 0x811c9dc5
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0
    hash ^= code
    hash = Math.imul(hash, 0x01000193)
  }
  return `${(hash >>> 0).toString(16).padStart(8, '0')}:${textLength(value)}`
}

/** The AI result only counts while it is ready and belongs to this caption. */
export function activePresentation(entry: PresentationCarrier | null | undefined): EntryPresentation | undefined {
  const presentation = entry?.presentation
  if (presentation === undefined || presentation.status !== 'ready') return undefined
  if (typeof presentation.headline !== 'string' || presentation.headline.trim() === '') return undefined
  if (presentation.sourceFingerprint !== titleFingerprint(entry?.title)) return undefined
  return presentation
}

/** The single displayed title for cards, headings, search results and labels. */
export function displayHeadline(entry: PresentationCarrier | null | undefined): string {
  const presentation = activePresentation(entry)
  if (presentation !== undefined) return presentation.headline as string
  return fallbackHeadline(entry?.title)
}
