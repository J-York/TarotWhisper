/** 只处理对白副本，保留手札原文。流式标记尚未闭合时也不能念出内部内容。 */
export function spokenLines(source: string): string[] {
  const plain = source
    .replace(/<(think|thinking)>[\s\S]*?(?:<\/\1>|$)/gi, '')
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/\[\s*emotion\s*:[^\]]*(?:\]|$)/gi, '')
    .replace(/<[^>]*(?:>|$)/g, '')
    .replace(/!?\[([^\]]+)\]\([^)]*(?:\)|$)/g, '$1')
    .replace(/^\s*(?:[-+•]|\d+[.)、])\s+/gm, '')
    .replace(/^[ \t]*[-=]{3,}[ \t]*$/gm, '')
    .replace(/[#*_>~\x60]/g, '')
    .replace(/[^\S\n]+/g, ' ')
    .trim();

  // 只根据已经读到的标点断句，后续流式增量不会把已读的句子挪到下一页。
  const lines: string[] = [];
  let line = '';
  let length = 0;
  function flush() {
    if (line.trim()) lines.push(line.trim());
    line = '';
    length = 0;
  }
  for (const char of plain) {
    if (char === '\n') {
      flush();
      continue;
    }
    if (!line && /[」』”’）】。！？!?…]/.test(char) && lines.length) {
      lines[lines.length - 1] += char;
      continue;
    }
    line += char;
    length += 1;
    if ((length >= 22 && /[。！？!?；]/.test(char)) ||
        (length >= 36 && /[，,、：\s]/.test(char)) || length >= 48) flush();
  }
  flush();
  return lines;
}
