import { NextRequest, NextResponse } from 'next/server'
import Anthropic from '@anthropic-ai/sdk'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/serverAuth'
import { DAILY_ANALYZE_LIMIT, since24h, type RegularMatch } from '@/lib/specials'
import { findRegularMatches } from '@/lib/specialsServer'

export const maxDuration = 60

// Fast, low-cost model for everyone (about 1 KRW a photo); staff get the most
// accurate one (about 30 KRW a photo) so the catalog they curate starts right.
const MODEL = 'claude-haiku-5-5'
const STAFF_MODEL = 'claude-opus-5-5'
const MAX_BYTES = 3 * 1024 * 1024
const MEDIA_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

// The fields the add form pre-fills. Unknown values are empty strings / 0 /
// an empty list rather than null, which keeps the schema simple.
const RESULT_SCHEMA = {
  type: 'object',
  properties: {
    isBearbrick: { type: 'boolean', description: 'Whether the photo shows a BE@RBRICK figure or its box' },
    name: {
      type: 'string',
      description:
        'Product name as collectors and shops write it, e.g. "BE@RBRICK KAWS COMPANION 100% & 400%". Empty if unsure.',
    },
    brandName: { type: 'string', description: 'Collaboration brand / artist / character, e.g. "KAWS". Empty if unknown.' },
    sizes: {
      type: 'array',
      items: { type: 'string', enum: ['S100', 'S200', 'S400', 'S1000', 'OTHER'] },
      description: 'Sizes in the photo or set (100% & 400% set = S100 and S400). Empty if unknown.',
    },
    otherSize: { type: 'integer', description: 'The % for an OTHER size such as 50 or 70, else 0' },
    releaseYear: { type: 'integer', description: 'Release year if known, else 0' },
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    box: {
      type: 'object',
      description:
        'Tight bounding box around the BE@RBRICK figure(s) only, as 0-1000 fractions of the image width (left, right) and height (top, bottom). All 0 if there is no figure.',
      properties: {
        left: { type: 'integer' },
        top: { type: 'integer' },
        right: { type: 'integer' },
        bottom: { type: 'integer' },
      },
      required: ['left', 'top', 'right', 'bottom'],
      additionalProperties: false,
    },
  },
  required: ['isBearbrick', 'name', 'brandName', 'sizes', 'otherSize', 'releaseYear', 'confidence', 'box'],
  additionalProperties: false,
}

type Result = {
  isBearbrick: boolean
  name: string
  brandName: string
  sizes: ('S100' | 'S200' | 'S400' | 'S1000' | 'OTHER')[]
  otherSize: number
  releaseYear: number
  confidence: 'high' | 'medium' | 'low'
  box: { left: number; top: number; right: number; bottom: number }
}

const PROMPT = `This photo was taken by a collector adding a BE@RBRICK (Medicom Toy) figure to their collection app. It is usually a collab, limited or event release rather than a numbered blind-box series figure.

Identify it and fill in the fields. Read any text on the box, tag or figure (brand names, "100%", "400%", "1000%") - that is the most reliable evidence. Use the name the product is sold under where you recognize it; otherwise describe it in the same style ("BE@RBRICK <brand/character> <variant> <size>"). If you are guessing, say so with confidence "low" rather than inventing a specific product name.

The photo is often a screenshot of a shop or social media page, or a shelf shot. Give "box" around the figure itself - every figure if it is a set shown together - leaving out the screen's interface, text, prices, the box or tag beside it, hands and background. If only the packaging is visible, box the packaging.`

// Photo first, everything else pre-filled: reads the photo and suggests
// name, brand, sizes and year. Never blocks registering - with no API key,
// over the daily cap, or on any error the client just shows an empty form.
export async function POST(request: NextRequest) {
  const session = await requireUser(request)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const userId = session.user.id
  const isStaff = session.user.role === 'ADMIN' || session.user.role === 'OWNER'

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: 'unavailable' }, { status: 503 })
  }

  const used = await prisma.specialAiLog.count({ where: { userId, createdAt: { gte: since24h() } } })
  if (used >= DAILY_ANALYZE_LIMIT) {
    return NextResponse.json({ error: 'daily_limit' }, { status: 429 })
  }

  const form = await request.formData().catch(() => null)
  const file = form?.get('image')
  if (!(file instanceof File)) return NextResponse.json({ error: 'image is required' }, { status: 400 })
  const mediaType = MEDIA_TYPES.find((t) => t === file.type)
  if (!mediaType || file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'unsupported image' }, { status: 400 })
  }
  const data = Buffer.from(await file.arrayBuffer()).toString('base64')

  let result: Result | null = null
  try {
    const client = new Anthropic()
    const response = await client.beta.messages.create({
      model: isStaff ? STAFF_MODEL : MODEL,
      max_tokens: isStaff ? 8000 : 4000,
      // Opus may decline a request on safety grounds; let the API retry it on
      // a fallback model instead of failing. Haiku has no server-side fallback.
      ...(isStaff ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const } : {}),
      output_config: { effort: 'low', format: { type: 'json_schema', schema: RESULT_SCHEMA } },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
            { type: 'text', text: PROMPT },
          ],
        },
      ],
    })
    if (response.stop_reason === 'end_turn') {
      const text = response.content.find((b) => b.type === 'text')
      if (text && text.type === 'text') result = JSON.parse(text.text) as Result
    } else {
      console.warn('analyze: stop_reason', response.stop_reason)
    }
  } catch (error) {
    if (error instanceof Anthropic.APIError) {
      console.error('analyze: Claude API error', error.status, error.message)
    } else {
      console.error('analyze failed:', error)
    }
  }

  await prisma.specialAiLog.create({ data: { userId, ok: !!result } })
  if (!result) return NextResponse.json({ error: 'analyze_failed' }, { status: 502 })

  const usable = result.isBearbrick && result.confidence !== 'low'
  // A crop is only worth suggesting if the box is sane and actually cuts
  // something away; the client pads it and does the cropping.
  const b = result.box
  const clamp = (n: number) => Math.min(1000, Math.max(0, Math.round(n)))
  const box =
    result.isBearbrick && b
      ? { left: clamp(b.left), top: clamp(b.top), right: clamp(b.right), bottom: clamp(b.bottom) }
      : null
  const boxOk =
    box &&
    box.right - box.left >= 50 &&
    box.bottom - box.top >= 50 &&
    (box.right - box.left) * (box.bottom - box.top) < 900_000
  let regular: RegularMatch[] = []
  if (usable && result.name) regular = await findRegularMatches(result.name, userId, 3)

  return NextResponse.json({
    isBearbrick: result.isBearbrick,
    confidence: result.confidence,
    // A low-confidence guess would only have to be erased - leave the name
    // empty so the person types it, but keep brand and size hints.
    name: usable ? result.name.trim() : '',
    brandName: result.isBearbrick ? result.brandName.trim() : '',
    sizes: result.isBearbrick ? [...new Set(result.sizes)] : [],
    otherSize: result.otherSize > 0 ? result.otherSize : null,
    releaseYear: result.releaseYear >= 2001 && result.releaseYear <= 2100 ? result.releaseYear : null,
    regular,
    box: boxOk ? box : null,
  })
}
