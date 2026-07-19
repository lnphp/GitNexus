import { invoke } from '@tauri-apps/api/core';
import type { AiCommitSettings } from '@/store/useSettingsStore';

interface AiChatParams {
  provider: string;
  api_key: string;
  model: string;
  base_url: string;
  prompt: string;
}

// 走 Rust 代理调用 AI（避免 webview CORS）
async function callAi(settings: AiCommitSettings, prompt: string): Promise<string> {
  const params: AiChatParams = {
    provider: settings.provider,
    api_key: settings.apiKey,
    model: settings.model,
    base_url: settings.baseUrl,
    prompt,
  };
  return invoke<string>('ai_chat', { params });
}

// 测试 API 连通性
export async function testAiConnection(settings: AiCommitSettings): Promise<string> {
  return callAi(settings, '请回复 "ok" 以确认连接成功。');
}

// 生成 commit message
export async function generateCommitMessage(
  settings: AiCommitSettings,
  diff: string,
): Promise<string> {
  const lang = settings.language === 'zh' ? '中文' : 'English';
  let styleHint: string;
  if (settings.style === 'custom' && settings.styleTemplate.trim()) {
    styleHint = `严格按照下面的模板格式输出（占位符用实际内容替换，不要保留花括号；不需要的占位符可省略整行）：\n${settings.styleTemplate}`;
  } else if (settings.style === 'conventional') {
    styleHint = '使用 Conventional Commits 规范（如 feat: / fix: / docs: 等前缀）';
  } else if (settings.style === 'concise') {
    styleHint = '简洁，一行摘要';
  } else {
    styleHint = '详细，包含摘要行和正文';
  }

  const emojiLine = settings.useEmoji
    ? '\n- 在类型前缀前加上合适的 emoji（如 ✨ feat、🐛 fix、📝 docs）'
    : '';

  const prompt = `你是一位专业的软件工程师，请根据下面的 Git diff 生成一条 commit message。

要求：
- 用${lang}撰写
- ${styleHint}${emojiLine}
- 只返回 commit message 本身，不要额外解释、不要用代码块包裹

Git diff:
${diff.slice(0, 8000)}`;

  return callAi(settings, prompt);
}
