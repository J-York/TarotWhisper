import type { DrawMode } from '@/hooks/useAgentChat';

const topics = [
  { label: '关系', question: '我和 Ta 的关系接下来会怎样发展？',
    icon: <path d="M12 21 3.4 12.3C-2 5.9 6.3-.4 12 6.4 17.7-.4 26 5.9 20.6 12.3Z M6 8q.6-1.7 2.3-1.5"/> },
  { label: '工作', question: '最近的工作状态，我该怎么调整？',
    icon: <><circle cx="12" cy="12" r="9.4"/><path d="m16.5 6.7-2.6 7.1-6.4 3.5 2.6-7.1Z"/></> },
  { label: '抉择', question: '眼前有两个选择，我该怎么决定？',
    icon: <path d="M12 21V13L4 5m0 6V5h6m4 0h6v6m0-6-8 8" /> },
  { label: '今日', question: '今天有什么需要特别留意的？',
    icon: <><circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2m0-16-2 2M6 18l-2 2"/></> },
];

export function SanctuaryOpening({ mode, onStart }: { mode: DrawMode; onStart: (text: string) => void }) {
  return (
    <>
      <p className="sanctuary-speaker">占卜师</p>
      <h1 className="sanctuary-line">
        {mode === 'oracle' ? '坐吧，我在听。今天想聊些什么？' : '想好一个问题，我们一起抽张牌吧。'}
      </h1>
      <div className="opening-topics" role="group" aria-label="从一个话题开始">
        {topics.map(({ label, question, icon }) => (
          <button className="table-choice" key={label} onClick={() => onStart(question)}>
            <svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none"
              strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{icon}</svg>
            {label}
          </button>
        ))}
      </div>
    </>
  );
}
