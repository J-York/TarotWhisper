import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: ReactNode;
    className?: string;
    title?: string;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('next/image', () => ({
  default: ({ alt }: { alt: string }) => <span role="img" aria-label={alt} />,
}));

vi.mock('@/hooks/useApiConfig', () => ({
  useApiConfig: () => ({
    config: { endpoint: 'https://api.example.com/v1/chat/completions', apiKey: 'sk-test', model: 'gpt-4o-mini' },
    saveConfig: vi.fn(),
    isLoaded: true,
    canUseApi: true,
    hasFallback: false,
  }),
}));

const COMPLETED_SESSION = [
  {
    id: 'u1',
    role: 'user',
    content: '最近的工作状态，我该怎么调整？',
  },
  {
    id: 'a1',
    role: 'agent',
    content: '这张愚者提醒你放下过重的包袱，给当下留出呼吸的空间。',
    status: 'done',
    error: null,
    mode: 'oracle',
    ritualStage: null,
    revealedCount: 1,
    spread: {
      id: 'single',
      name: 'Single Card',
      nameCn: '单牌占卜',
      description: '抽取一张牌',
      positions: [
        { id: 'single-1', name: 'Present', nameCn: '当下指引', description: '回应此刻的核心' },
      ],
    },
    spreadReason: '先抽一张牌看清当下的核心。',
    drawnCards: [
      {
        card: {
          id: 'major-0',
          name: 'The Fool',
          nameCn: '愚者',
          arcana: 'major',
          number: 0,
          image: '/cards/ar00.jpg',
          keywords: { upright: ['新开始', '信任'], reversed: ['犹豫', '冲动'] },
          meaning: { upright: '新的旅程', reversed: '暂缓脚步' },
        },
        isReversed: false,
        position: { id: 'single-1', name: 'Present', nameCn: '当下指引', description: '回应此刻的核心' },
      },
    ],
    notice: null,
    readingId: 'reading-1',
    retry: null,
    followUps: [],
  },
];

describe('OraclePage 底栏小字操作与新一轮占卜切换', () => {
  beforeEach(() => {
    vi.resetModules();
    window.localStorage.clear();
    window.history.replaceState(null, '', '/');
  });

  it('首页采用聚焦主按钮与轻巧小字切换选牌方式，无厚重切换栏', async () => {
    const { default: OraclePage } = await import('@/app/page');
    render(<OraclePage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '坐下聊聊' })).toBeInTheDocument();
    });

    expect(screen.queryByRole('group', { name: '选牌方式' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '改由我自己抽' }));
    expect(screen.getByRole('button', { name: '开始抽牌' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '改和占卜师对坐' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '改和占卜师对坐' }));
    expect(screen.getByRole('button', { name: '坐下聊聊' })).toBeInTheDocument();
  });

  it('占卜完成后点击「开启新一轮」不弹出模式切换栏，并支持行内切换模式、回到追问与翻开新的一页', async () => {
    window.localStorage.setItem('mystic-tarot-chat-v1', JSON.stringify(COMPLETED_SESSION));
    const { default: OraclePage } = await import('@/app/page');
    render(<OraclePage />);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '追问' })).toBeInTheDocument();
    });

    // 牌面上的牌名小字可直接跳转到牌典，落款处可直接跳转到手札
    const cardLink = screen.getByRole('link', { name: '愚者' });
    expect(cardLink).toHaveAttribute('href', '/library?card=major-0');
    const historyLink = screen.getByRole('link', { name: '在手札中查看 →' });
    expect(historyLink).toHaveAttribute('href', '/history/reading-1');

    // 点击「开启新一轮」：保持单行底栏，不渲染「选牌方式」按钮组，并保留可逆小字操作
    fireEvent.click(screen.getByRole('button', { name: '开启新一轮' }));
    expect(screen.queryByRole('group', { name: '选牌方式' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '坐下聊聊' })).toBeInTheDocument();
    expect(screen.getByText(/正在开启新一轮 · 占卜师对坐/)).toBeInTheDocument();

    // 在小字行内切换为自己抽，不跳动布局
    fireEvent.click(screen.getByRole('button', { name: '改由我自己抽' }));
    expect(screen.getByRole('button', { name: '开始抽牌' })).toBeInTheDocument();
    expect(screen.getByText(/正在开启新一轮 · 我自己抽/)).toBeInTheDocument();

    // 可随时点击「回到追问」切回追问态
    fireEvent.click(screen.getByRole('button', { name: '回到追问' }));
    expect(screen.getByRole('button', { name: '追问' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '开启新一轮' })).toBeInTheDocument();

    // 点击底栏「翻开新的一页」回到全新首页
    fireEvent.click(screen.getByRole('button', { name: '翻开新的一页' }));
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: '追问' })).not.toBeInTheDocument();
    });
  });

  it('支持通过 ?q= 跳转链接预填问题并自动清空 URL 查询参数', async () => {
    window.history.replaceState(null, '', '/?q=%E4%BB%8A%E5%A4%A9%E7%BF%BB%E5%88%B0%E4%BA%86%E6%84%9A%E8%80%85');
    const { default: OraclePage } = await import('@/app/page');
    render(<OraclePage />);

    await waitFor(() => {
      expect(screen.getByLabelText('你的问题')).toHaveValue('今天翻到了愚者');
    });
    expect(window.location.search).toBe('');
  });
});
