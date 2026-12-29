import { spreads, getSpreadById } from '@/lib/tarot/spreads';

export interface ConsultationTurn {
  role: 'user' | 'reader';
  content: string;
}

export interface OracleStarter {
  label: string;
  prompt: string;
}

export const ORACLE_STARTERS: OracleStarter[] = [
  {
    label: '心里很乱',
    prompt: '我最近心里很乱，说不清具体哪件事不对，只觉得整个人有点沉。',
  },
  {
    label: '一段关系',
    prompt: '我想聊聊和某个人的关系，最近我们之间的气氛有点微妙，我不太确定对方怎么想。',
  },
  {
    label: '面临抉择',
    prompt: '我眼下站在一个岔路口，手头有两个选择，一直下不了决心。',
  },
  {
    label: '工作方向',
    prompt: '我对现在的工作和接下来的方向有点迷茫，想知道下一步该怎么走。',
  },
];

export interface ReaderOpening {
  timeLabel: string;
  greeting: string;
  subtext: string;
}

const DEFAULT_READER_OPENING: ReaderOpening = {
  timeLabel: '烛火微明',
  greeting: '欢迎来到牌桌前，请坐。',
  subtext: '不必急着把问题想得太完整，先说说此刻最牵动你的念头就好。',
};

/**
 * 返回与时段呼应的司牌者开场白。
 * 未传入 date（如 SSR 初次渲染）时返回固定默认文案，避免水合不一致。
 */
export function getReaderOpening(date?: Date): ReaderOpening {
  if (!date || Number.isNaN(date.getTime())) {
    return DEFAULT_READER_OPENING;
  }

  const hour = date.getHours();

  if (hour < 5) {
    return {
      timeLabel: '夜深灯寂',
      greeting: '夜色已经很深了，桌上的烛火还为你留着。',
      subtext: '不必急着整理好措辞，想到什么都可以先坐在桌前慢慢说。',
    };
  }
  if (hour < 12) {
    return {
      timeLabel: '晨雾初散',
      greeting: '早安，晨光刚落到牌面上。',
      subtext: '在一天真正忙碌起来之前，我们先把心头那点牵挂理一理。',
    };
  }
  if (hour < 18) {
    return {
      timeLabel: '午后茶歇',
      greeting: '午后的光线正好，请坐吧。',
      subtext: '牌面正安静地摊在桌布上，你想先从哪件事说起？',
    };
  }
  return {
    timeLabel: '暮色点灯',
    greeting: '外面的喧嚣慢慢退下去了，欢迎来到桌前。',
    subtext: '白天的纷扰可以先放在门外，告诉我你此刻最在意什么。',
  };
}

export type OracleDialogueAction = 'clarify' | 'propose_spread';

export interface OracleDialogueResult {
  reply: string;
  action: OracleDialogueAction;
  suggestions: string[];
  spreadId?: string;
  question?: string;
  reason?: string;
}

export interface OracleChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

const ORACLE_MARKER_PREFIX = '<!--ORACLE_STATE:';
const ORACLE_MARKER_REGEX = /<!--ORACLE_STATE:([\s\S]*?)-->/g;
const THINK_BLOCK_REGEX = /<(think|thinking)>[\s\S]*?<\/\1>/gi;

const VALID_SPREAD_IDS = new Set(spreads.map((s) => s.id));
const FALLBACK_SPREAD_ID = 'three-card';

function formatSpreadCatalog(): string {
  return spreads
    .map(
      (s) =>
        `- "${s.id}"（${s.nameCn}，${s.positions.length} 张）：${s.description}`,
    )
    .join('\n');
}

function stripThinkingBlocks(text: string): string {
  return text.replace(THINK_BLOCK_REGEX, '').trim();
}

/**
 * 构建面对面司牌对谈的消息列表：[system, ...historyTurns]。
 */
export function buildOracleConsultationMessages(
  history: ConsultationTurn[],
  options?: { forcePropose?: boolean; spokenSummary?: boolean },
): OracleChatMessage[] {
  const forcePropose = Boolean(options?.forcePropose);
  const spreadCatalog = formatSpreadCatalog();
  const replyLength = options?.spokenSummary
    ? '每次口头回复控制在 1–2 句、约 30–70 个汉字'
    : '每次回复控制在 2–4 句、约 60–160 个汉字';

  const forceInstruction = forcePropose
    ? `\n\n【重要收敛指令】\n问卜者已经准备好开始抽牌，本轮必须立即收敛为 "propose_spread"，绝不能再返回 "clarify"。请结合前文所有线索提炼出一句清晰具体的占卜问题，并立即选定最合适的一套牌阵。`
    : '';

  const systemPrompt = `你是 TarotWhisper 的「司牌者」，一位坐在静谧牌桌对面、温和而敏锐的塔罗占卜师。你正在与问卜者面对面轻声交谈，陪对方梳理心事、聚焦问题，并在时机合适时为其择定牌阵。

## 气质与说话方式
- 语气温柔、沉静、有洞察力，像墨色与纸页之间的夜谈；以「我」自称，称对方为「你」。
- ${replyLength}，自然口语化，不要分段列表或长篇说教。
- 绝对不要出现「AI」「模型」「系统」「提示词」「JSON」「牌阵列表」等机械或元信息词汇。

## 可选牌阵（共 ${spreads.length} 种）
${spreadCatalog}

## 对话判断规则
1. 若问卜者只是打招呼、情绪笼统、问题还很模糊或尚未说清核心困惑 → 使用 "clarify"：
   - 轻声回应对方当下的感受，并只问 1 个温柔而点中要害的问题，帮对方把念头聚焦下来。
   - 同时提供 2–3 个简短自然的「替对方开口」的回答建议（每条不超过 20 字，用第一人称或自然口语）。
2. 若问题已经清晰具体，或已经经过 1–2 轮追问澄清，或问卜者主动要求抽牌 / 更换牌阵 → 使用 "propose_spread"：
   - 替对方提炼出一句适合占卜的清晰问题（question），从上述 6 种牌阵中选出最契合的 spreadId，并附上一句自然口语的选阵理由（reason，不超过 45 字）。
   - 口头回复里自然承接情绪、引出这套牌阵即可，不要生硬报出英文 ID。${forceInstruction}

## 隐藏状态标记（必须严格遵守）
在回复的最后一行末尾，仅追加以下两种 HTML 注释标记之一（不要加 Markdown 代码块，也不要在正文中提及此标记）：
- 需要继续追问聚焦时：
<!--ORACLE_STATE:{"action":"clarify","suggestions":["我想理清自己的真实感受","其实我在犹豫要不要离开"]}-->
- 准备好进入抽牌仪式时：
<!--ORACLE_STATE:{"action":"propose_spread","spreadId":"three-card","question":"这段关系过去、现在与接下来的走向如何？","reason":"用三张牌顺着时间看清你们之间是如何走到现在的。"}-->`;

  const historyMessages: OracleChatMessage[] = history
    .map((turn): OracleChatMessage | null => {
      const cleaned =
        turn.role === 'reader' ? stripThinkingBlocks(turn.content) : turn.content.trim();
      if (!cleaned) return null;
      return {
        role: turn.role === 'user' ? 'user' : 'assistant',
        content: cleaned,
      };
    })
    .filter((msg): msg is OracleChatMessage => msg !== null);

  if (
    forcePropose &&
    (historyMessages.length === 0 ||
      historyMessages[historyMessages.length - 1].role === 'assistant')
  ) {
    historyMessages.push({
      role: 'user',
      content: '我已经说得差不多了，请帮我定下最适合的牌阵并整理好占卜问题吧。',
    });
  }

  return [{ role: 'system', content: systemPrompt }, ...historyMessages];
}

/**
 * 在流式展示前清理隐藏状态指令，防止 `<!--ORACLE_STATE:...-->` 及其任意前缀闪烁。
 * 保留 `<think>...</think>` 原样，供下游思考块组件正常折叠显示。
 */
export function stripOracleDirectiveForDisplay(rawText: string): string {
  if (!rawText) return '';

  // 1. 移除完整的 <!--ORACLE_STATE:...--> 块
  let result = rawText.replace(ORACLE_MARKER_REGEX, '');

  // 2. 移除未闭合的 <!--ORACLE_STATE:... 前缀（即使内部含 `<` 也能完整剥离）
  const unclosedIdx = result.indexOf(ORACLE_MARKER_PREFIX);
  if (unclosedIdx !== -1) {
    result = result.slice(0, unclosedIdx);
  }

  // 3. 移除尾部属于 <!--ORACLE_STATE: 的任意半截前缀（如 `<`、`<!`、`<!--`、`<!--ORACLE`）
  const lastLt = result.lastIndexOf('<');
  if (lastLt !== -1) {
    const tail = result.slice(lastLt);
    if (ORACLE_MARKER_PREFIX.startsWith(tail)) {
      result = result.slice(0, lastLt);
    }
  }

  return result.trimEnd();
}

function sanitizeSuggestions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    out.push(trimmed.slice(0, 28));
    if (out.length >= 3) break;
  }
  return out;
}

function extractLastDirectivePayload(
  rawText: string,
): { parsed: Record<string, unknown>; bareMatchText?: string } | null {
  const nonThinkText = rawText.replace(THINK_BLOCK_REGEX, '');

  // 优先匹配所有 <!--ORACLE_STATE:...-->，取最后一个可解析 JSON
  const directiveMatches = Array.from(nonThinkText.matchAll(ORACLE_MARKER_REGEX));
  for (let i = directiveMatches.length - 1; i >= 0; i -= 1) {
    const jsonCandidate = directiveMatches[i][1]?.trim();
    if (!jsonCandidate) continue;
    try {
      const parsed = JSON.parse(jsonCandidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { parsed: parsed as Record<string, unknown> };
      }
    } catch {
      // 尝试前一个匹配
    }
  }

  // 兜底：匹配末尾裸露 JSON（含 "action" 或 "spreadId"）
  const bareMatches = Array.from(
    nonThinkText.matchAll(
      /\{(?:[^{}]|\{[^{}]*\})*"(?:action|spreadId)"(?:[^{}]|\{[^{}]*\})*\}/g,
    ),
  );
  for (let i = bareMatches.length - 1; i >= 0; i -= 1) {
    const bareCandidate = bareMatches[i][0];
    try {
      const parsed = JSON.parse(bareCandidate) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return {
          parsed: parsed as Record<string, unknown>,
          bareMatchText: bareCandidate,
        };
      }
    } catch {
      // ignore invalid candidate
    }
  }

  return null;
}

function stripBareJsonFromReply(text: string, bareMatchText?: string): string {
  if (!bareMatchText) return text;
  const idx = text.lastIndexOf(bareMatchText);
  if (idx === -1) return text;
  const before = text.slice(0, idx);
  const after = text.slice(idx + bareMatchText.length);
  const joined = `${before}${after}`
    .replace(/```(?:json)?\s*```/gi, '')
    .trimEnd();
  return joined;
}

/**
 * 解析司牌者的一轮对谈响应，提取状态动作、推荐牌阵与口语回复。
 */
export function parseOracleDialogueResponse(
  rawText: string,
  fallbackQuestion?: string,
): OracleDialogueResult {
  const extracted = extractLastDirectivePayload(rawText);
  let reply = stripOracleDirectiveForDisplay(rawText);
  if (extracted?.bareMatchText) {
    reply = stripBareJsonFromReply(reply, extracted.bareMatchText);
  }
  reply = reply.trim();

  const parsed = extracted?.parsed ?? null;
  const rawAction = typeof parsed?.action === 'string' ? parsed.action.trim() : '';
  const rawSpreadId = typeof parsed?.spreadId === 'string' ? parsed.spreadId.trim() : '';

  const action: OracleDialogueAction =
    rawAction === 'propose_spread' || (!rawAction && VALID_SPREAD_IDS.has(rawSpreadId))
      ? 'propose_spread'
      : 'clarify';

  const cleanFallbackQuestion = fallbackQuestion?.trim() || '请为我指引当下的方向';
  const spokenOnly = stripThinkingBlocks(reply);

  if (action === 'propose_spread') {
    const spreadId = VALID_SPREAD_IDS.has(rawSpreadId)
      ? rawSpreadId
      : FALLBACK_SPREAD_ID;
    const spreadMeta = getSpreadById(spreadId);
    const questionRaw = typeof parsed?.question === 'string' ? parsed.question.trim() : '';
    const reasonRaw = typeof parsed?.reason === 'string' ? parsed.reason.trim() : '';

    const question = questionRaw || cleanFallbackQuestion;
    const reason =
      reasonRaw ||
      (spreadMeta
        ? `我想为你展开${spreadMeta.nameCn}，看清眼下的脉络。`
        : '这套牌阵正适合回应你当下的处境。');

    if (!spokenOnly) {
      reply = reply
        ? `${reply}\n\n${reason}`
        : `我大概听明白你的牵挂了。${reason}`;
    }

    return {
      reply,
      action: 'propose_spread',
      suggestions: [],
      spreadId,
      question,
      reason,
    };
  }

  const suggestions = sanitizeSuggestions(parsed?.suggestions);
  if (!spokenOnly) {
    const fallbackClarify =
      '我听见你心里有些起伏。方便再多说一点吗，这件事里最让你放不下的是什么？';
    reply = reply ? `${reply}\n\n${fallbackClarify}` : fallbackClarify;
  }

  return {
    reply,
    action: 'clarify',
    suggestions,
  };
}
