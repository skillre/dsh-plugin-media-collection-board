import { describe, expect, it } from 'vitest'
import {
  canonicalKeyFor,
  classifyUrl,
  cleanUrl,
  extractUrls,
  normalizeCategoryName,
  normalizeUrl,
  recognizeLinks,
} from '../src/link.js'

describe('link extraction and recognition', () => {
  it('extracts a link from a Douyin share text with Chinese prose and punctuation', () => {
    const text = '8.36 复制打开抖音，看看【测试博主】的作品 https://v.douyin.com/iAbCdEf/ 很有启发！'
    expect(extractUrls(text)).toEqual(['https://v.douyin.com/iAbCdEf/'])
  })

  it('drops trailing sentence punctuation from a pasted URL', () => {
    expect(cleanUrl('https://www.douyin.com/video/1234567890123456789。')).toBe('https://www.douyin.com/video/1234567890123456789')
    expect(extractUrls('看这里：https://www.douyin.com/video/1234567890123456789，再说一次')).toEqual([
      'https://www.douyin.com/video/1234567890123456789',
    ])
  })

  it('finds multiple links and preserves order', () => {
    const text = 'a https://v.douyin.com/one/ b https://www.douyin.com/video/222 c'
    expect(extractUrls(text)).toEqual(['https://v.douyin.com/one/', 'https://www.douyin.com/video/222'])
  })

  it('accepts a bare v.douyin.com short link without a protocol', () => {
    expect(extractUrls('复制 v.douyin.com/AbCd123/ 看看')).toEqual(['https://v.douyin.com/AbCd123'])
  })

  it('returns nothing for prose without a link', () => {
    expect(extractUrls('这条没有链接，只有文字。')).toEqual([])
    expect(recognizeLinks('没有链接')).toEqual([])
  })

  it('classifies direct video, share video, short link and creator URLs', () => {
    expect(classifyUrl('https://www.douyin.com/video/7000000000000000001')).toMatchObject({
      kind: 'video',
      platform: 'douyin',
      videoId: '7000000000000000001',
    })
    expect(classifyUrl('https://www.iesdouyin.com/share/video/7000000000000000001?x=1')).toMatchObject({
      kind: 'video',
      videoId: '7000000000000000001',
    })
    const short = classifyUrl('https://v.douyin.com/iAbCdEf/')
    expect(short).toMatchObject({ kind: 'video', platform: 'douyin' })
    expect(short.videoId).toBeUndefined()
    expect(classifyUrl('https://www.douyin.com/user/MS4wLjABAAAA?from=share')).toMatchObject({
      kind: 'creator',
      platform: 'douyin',
      creatorIdOnPlatform: 'MS4wLjABAAAA',
    })
  })

  it('rejects note (图文) and non-Douyin links with a reason', () => {
    const note = classifyUrl('https://www.douyin.com/note/7000000000000000001')
    expect(note.kind).toBe('unsupported')
    expect(note.reason).toContain('图文')
    const other = classifyUrl('https://www.example.com/video/1')
    expect(other.kind).toBe('unsupported')
    expect(other.reason).toContain('只支持抖音')
    expect(classifyUrl('not a url').kind).toBe('unsupported')
    expect(classifyUrl('ftp://www.douyin.com/video/1').kind).toBe('unsupported')
  })

  it('normalizes URLs for dedupe: lowercases host, strips tracking params, hash and trailing slash', () => {
    expect(normalizeUrl('https://WWW.Douyin.com/video/123/?utm_source=x&utm_medium=y#frag')).toBe(
      'https://douyin.com/video/123',
    )
    expect(normalizeUrl('https://www.douyin.com/video/123?foo=bar')).toBe('https://douyin.com/video/123?foo=bar')
  })

  it('builds dedupe keys: video id first, normalized URL fallback', () => {
    expect(canonicalKeyFor('douyin', '123', 'https://v.douyin.com/x/')).toBe('video:douyin:123')
    expect(canonicalKeyFor('douyin', undefined, 'https://v.douyin.com/x/')).toBe('url:https://v.douyin.com/x')
  })

  it('normalizes category names for same-creator duplicate checks', () => {
    expect(normalizeCategoryName('  #商业观察  ')).toBe('商业观察')
    expect(normalizeCategoryName('话题：内容方法')).toBe('内容方法')
    expect(normalizeCategoryName('“商业  观察”')).toBe('商业 观察')
    expect(normalizeCategoryName('   ')).toBe('')
  })
})
