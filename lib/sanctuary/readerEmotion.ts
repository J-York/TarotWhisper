/**
 * Local emotion classifier and hidden emotion-tag parser/stripper.
 *
 * - Zero extra model requests.
 * - Hidden emotion markers (<!--emotion:comfort--> or [emotion:comfort]) are
 *   stripped before text ever reaches spoken turns or journal prose.
 * - Never reacts negatively just because a tarot card name looks dark
 *   (e.g. Death, Tower, Devil, 死神, 高塔, 恶魔).
 */

export type ReaderEmotion =
  | 'comfort'
  | 'smile'
  | 'thinking'
  | 'listening'
  | 'nod'
  | 'neutral';

const VALID_EMOTIONS = new Set<ReaderEmotion>([
  'comfort',
  'smile',
  'thinking',
  'listening',
  'nod',
  'neutral',
]);

const COMPLETE_TAG_RE = /(?:<!--\s*emotion\s*:\s*([a-z-]+)\s*-->|\[\s*emotion\s*:\s*([a-z-]+)\s*\])/gi;
const TRAILING_PARTIAL_TAG_RE = /(?:<!--\s*emotion\b[^>]*$|\[\s*emotion\b[^\]]*$)/i;

/**
 * Extracts the latest valid hidden emotion tag from a text string, if any.
 */
export function extractHiddenEmotionTag(text: string): ReaderEmotion | null {
  if (!text) return null;
  let found: ReaderEmotion | null = null;
  COMPLETE_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = COMPLETE_TAG_RE.exec(text)) !== null) {
    const raw = (match[1] ?? match[2] ?? '').trim().toLowerCase() as ReaderEmotion;
    if (VALID_EMOTIONS.has(raw)) {
      found = raw;
    }
  }
  return found;
}

/**
 * Removes both complete and streaming-incomplete hidden emotion markers so they
 * never leak into spoken dialogue or journal content.
 */
export function stripHiddenEmotionTags(text: string): string {
  if (!text) return text;
  return text
    .replace(COMPLETE_TAG_RE, '')
    .replace(TRAILING_PARTIAL_TAG_RE, '')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/**
 * Strip tarot card names before sentiment heuristics so dark card names
 * never trigger false distress/comfort emotions.
 */
const TAROT_CARD_NAMES_RE =
  /(?:死神|高塔|恶魔|倒吊人|审判|月亮|宝剑[三五八九十3589]|宝剑10|圣杯五|圣杯5|星币五|星币5|the\s+tower|the\s+devil|death\s+card|ten\s+of\s+swords|three\s+of\s+swords|five\s+of\s+cups)/gi;

const NOD_PATTERNS = [
  /(?:说得|讲得|解得)?(?:好准|太准|很准|真准)/,
  /(?:有道理|确实|的确|没错|原来如此|懂了|明白了|豁然开朗|说到点子上|说到我心里)/,
  /(?:谢谢|感谢|多谢)/,
  /\b(?:spot on|makes sense|resonates|thank you|thanks|exactly right|true)\b/i,
];

const COMFORT_PATTERNS = [
  /(?:焦虑|难过|失落|无助|崩溃|害怕|好怕|担心|痛苦|委屈|想哭|哭了|抑郁|绝望|煎熬|窒息)/,
  /(?:分手|失恋|被裁|失业|撑不住|好累|太累|心累|压力(?:好|很|太)?大|睡不着|失眠|孤单|孤独)/,
  /\b(?:anxious|anxiety|sad|helpless|heartbroken|overwhelmed|stressed|scared|crying|lonely|exhausted|depressed|lost)\b/i,
];

const SMILE_PATTERNS = [
  /(?:好开心|很开心|超开心|开心|高兴|欣慰|松了口气|太好了|好消息|成功了|通过了|录取|升职|涨薪|脱单|复合|幸福|期待)/,
  /\b(?:happy|excited|good news|great news|relieved|wonderful|grateful|promoted|accepted|celebrat)/i,
];

const THINKING_PATTERNS = [
  /(?:犹豫|纠结|困惑|迷茫|不确定|不知道|拿不定|两难|权衡|怎么选|选哪|该不该|要不要|值不值得|是不是该|还是)/,
  /\b(?:hesitat|confused|unsure|uncertain|torn between|should i|don't know|whether to|dilemma)\b/i,
];

const LISTENING_PATTERNS = [
  /(?:其实我|最近我|我和[他她]|我们(?:在一起|认识|吵架|相处)|事情是这样|背景是|补充一下|说来话长)/,
  /\b(?:recently i|lately i|to give context|my partner and i|here is what happened)\b/i,
];

export interface EmotionContext {
  isFollowUp?: boolean;
}

/**
 * Classifies user message tone locally into a restrained reader emotion.
 * Falls back to 'neutral' whenever signals are absent or ambiguous.
 */
export function detectLocalEmotion(
  rawInput: string,
  context?: EmotionContext,
): ReaderEmotion {
  void context;
  const cleaned = stripHiddenEmotionTags(rawInput)
    .replace(TAROT_CARD_NAMES_RE, ' ')
    .trim();

  if (!cleaned) return 'neutral';

  if (COMFORT_PATTERNS.some((re) => re.test(cleaned))) return 'comfort';
  if (SMILE_PATTERNS.some((re) => re.test(cleaned))) return 'smile';
  if (NOD_PATTERNS.some((re) => re.test(cleaned))) return 'nod';
  if (THINKING_PATTERNS.some((re) => re.test(cleaned))) return 'thinking';
  if (cleaned.length >= 42 || LISTENING_PATTERNS.some((re) => re.test(cleaned))) {
    return 'listening';
  }
  return 'neutral';
}

const FAREWELL_PATTERNS = [
  /(?:再见|拜拜|掰掰|先走了|下次见|晚安|今天就到这里|今天就到这|先聊到这里|先聊到这|先这样吧)/,
  /\b(?:goodbye|good bye|bye|see you|good night|goodnight|that's all for today)\b/i,
];

/**
 * Detects explicit conversational farewells so the reader can trigger the
 * farewell action without hijacking ordinary gratitude ("谢谢") that maps to nod.
 */
export function isFarewellMessage(rawInput: string): boolean {
  const text = rawInput.trim();
  if (!text) return false;
  return FAREWELL_PATTERNS.some((re) => re.test(text));
}
