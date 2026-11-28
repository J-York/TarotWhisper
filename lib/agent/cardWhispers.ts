import { DrawnCard, SpreadPosition } from '@/lib/tarot/types';

/**
 * 抽牌仪式中的位置引导语：由司牌者轻声提示当前这一张牌要问什么。
 */
export function getPositionGuideWhisper(
  position: SpreadPosition,
  index: number,
  total: number,
): string {
  const name = position.nameCn;
  const desc = position.description;

  if (total <= 1) {
    return `伸手挑一张「${name}」吧——${desc}，顺着直觉落指就好。`;
  }

  if (index <= 0) {
    return `先为第一处「${name}」抽一张：${desc}。`;
  }

  if (index >= total - 1) {
    return `最后一张留给「${name}」——${desc}，让它把整副牌的话收拢。`;
  }

  switch (index % 3) {
    case 0:
      return `接下来看「${name}」：${desc}。`;
    case 1:
      return `指尖再往前走，第 ${index + 1} 张留给「${name}」——${desc}。`;
    default:
      return `静一静心，为「${name}」翻开下一张：${desc}。`;
  }
}

/**
 * 每抽出一张牌时的即时轻声回应：结合大小阿卡纳、四元素花色、正逆位与收尾状态。
 */
export function getCardPickWhisper(
  drawn: DrawnCard,
  index: number,
  total: number,
): string {
  const cardName = drawn.card.nameCn;
  const posName = drawn.position.nameCn;
  const isReversed = drawn.isReversed;

  let core: string;

  if (drawn.card.type === 'major') {
    core = isReversed
      ? `大阿卡纳「${cardName}」逆位停在「${posName}」——像一声向内折返的提醒，有些课题正暗暗蓄力。`
      : `大阿卡纳「${cardName}」正位落在了「${posName}」——一股不容忽视的课题正在牌面上显影。`;
  } else {
    switch (drawn.card.suit) {
      case 'wands':
        core = isReversed
          ? `「${cardName}」逆位落在「${posName}」——权杖的火意略微收拢，或许是在等你先把节奏调匀。`
          : `「${cardName}」正位落在「${posName}」——权杖带着火意与行动力，心里的念头正想往前推进一步。`;
        break;
      case 'cups':
        core = isReversed
          ? `「${cardName}」逆位映在「${posName}」——圣杯微微倾斜，有些没说出口的情绪还留在杯底。`
          : `「${cardName}」正位映在「${posName}」——圣杯盛着流动的情意与直觉，水波正轻轻回应你。`;
        break;
      case 'swords':
        core = isReversed
          ? `「${cardName}」逆位落于「${posName}」——宝剑的锋芒向内收了收，思绪或许还在自己和自己较劲。`
          : `「${cardName}」正位落于「${posName}」——宝剑的风很清冽，事情的轮廓正在变得分明。`;
        break;
      case 'pentacles':
        core = isReversed
          ? `「${cardName}」逆位停在「${posName}」——星币提示着现实里的松动或迟疑，不妨慢一步看清立足处。`
          : `「${cardName}」正位稳在「${posName}」——星币沉实而具体，答案落回了日常与现实的分量上。`;
        break;
      default:
        core = isReversed
          ? `「${cardName}」逆位落在了「${posName}」，带着一丝向内回望的意味。`
          : `「${cardName}」正位落在了「${posName}」。`;
        break;
    }
  }

  if (index >= total - 1) {
    const closing =
      total <= 1
        ? ' 牌已经显出来了，我这就为你细看。'
        : ' 牌面已经全部展开了，让我替你把它们连成一句话。';
    return `${core}${closing}`;
  }

  return core;
}
