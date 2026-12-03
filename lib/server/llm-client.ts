import type { LlmConfig } from '@/lib/types';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h === '[::1]' ||
    h.endsWith('.local') ||
    h.endsWith('.internal')
  ) {
    return true;
  }
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
  }
  return false;
}

export function validateLlmBaseUrl(rawUrl: string): { ok: true; url: string } | { ok: false; error: string } {
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, error: 'Base URL 不能为空' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { ok: false, error: 'Base URL 必须使用 https:// 或 http:// 协议' };
    }
    if (isBlockedHostname(parsed.hostname)) {
      return { ok: false, error: '不允许配置内网或本地回环地址作为大模型端点' };
    }
    return { ok: true, url: trimmed };
  } catch {
    return { ok: false, error: 'Base URL 格式无效' };
  }
}

export function isSafeImageUrl(urlStr: string): boolean {
  const trimmed = urlStr.trim();
  if (trimmed.startsWith('data:image/')) {
    return /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed);
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function safeParseUpstreamJson<T>(rawText: string, status: number): T {
  try {
    return JSON.parse(rawText) as T;
  } catch {
    if (/^\s*<!doctype|^\s*<html/i.test(rawText)) {
      throw new Error(`上游模型接口返回网页而非 JSON（HTTP ${status}），请检查 Base URL 是否包含 /v1`);
    }
    throw new Error(`上游模型返回非 JSON 格式（HTTP ${status}）：${rawText.slice(0, 140)}`);
  }
}

export function formatFriendlyLlmError(err: unknown): string {
  const raw = err instanceof Error ? err.message : '模型调用失败';
  if (/401|Invalid token|unauthorized|invalid_api_key/i.test(raw)) {
    return 'API Key 鉴权失败（Invalid token），请管理员前往管理后台更新有效的密钥';
  }
  if (/403/i.test(raw)) {
    return '模型接口拒绝访问（HTTP 403），请检查密钥权限或配额';
  }
  if (/404/i.test(raw)) {
    return '未找到对应模型或接口路径（HTTP 404），请检查 Base URL 与模型名称';
  }
  if (/aborted|timeout/i.test(raw)) {
    return '上游模型响应超时，请稍后重试';
  }
  return raw;
}

function extractImageUrlFromText(text: string): string | null {
  const dataMatch = /(data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+)/i.exec(text);
  if (dataMatch && isSafeImageUrl(dataMatch[1])) {
    return dataMatch[1];
  }
  const mdMatch = /!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/i.exec(text);
  if (mdMatch && isSafeImageUrl(mdMatch[1])) {
    return mdMatch[1];
  }
  const urlMatch = /(https?:\/\/[^\s"'<>]+\.(?:png|jpe?g|webp|gif)(?:\?[^\s"'<>]*)?)/i.exec(text);
  if (urlMatch && isSafeImageUrl(urlMatch[1])) {
    return urlMatch[1];
  }
  return null;
}

export async function callLlmChatCompletion(
  config: LlmConfig,
  messages: ChatMessage[],
  opts?: { maxTokens?: number; temperature?: number; timeoutMs?: number }
): Promise<{ content: string; latencyMs: number; model: string }> {
  const check = validateLlmBaseUrl(config.baseUrl);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const endpoint = `${check.url}/chat/completions`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts?.timeoutMs ?? 40000);
  const startedAt = Date.now();

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.textModel,
        messages,
        temperature: opts?.temperature ?? 0.5,
        max_tokens: opts?.maxTokens ?? 1800,
      }),
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;
    const rawText = await res.text();
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${rawText.slice(0, 300)}`);
    }

    const data = safeParseUpstreamJson<{
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    }>(rawText, res.status);
    const content = data.choices?.[0]?.message?.content ?? '';
    if (!content) {
      throw new Error('模型未返回有效文本内容');
    }

    return {
      content,
      latencyMs,
      model: data.model || config.textModel,
    };
  } finally {
    clearTimeout(timeout);
  }
}

export async function callLlmImageGeneration(
  config: LlmConfig,
  prompt: string,
  opts?: { timeoutMs?: number }
): Promise<{ imageUrl: string; latencyMs: number }> {
  const check = validateLlmBaseUrl(config.baseUrl);
  if (!check.ok) {
    throw new Error(check.error);
  }

  const endpoint = `${check.url}/images/generations`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts?.timeoutMs ?? 45000);
  const startedAt = Date.now();

  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.imageModel,
        prompt,
        n: 1,
        size: '1024x1024',
      }),
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;
    const rawText = await res.text();

    if (res.ok) {
      const data = safeParseUpstreamJson<{
        data?: Array<{ url?: string; b64_json?: string }>;
      }>(rawText, res.status);
      const first = data.data?.[0];
      if (first?.b64_json) {
        return { imageUrl: `data:image/png;base64,${first.b64_json}`, latencyMs };
      }
      if (first?.url && isSafeImageUrl(first.url)) {
        return { imageUrl: first.url, latencyMs };
      }
    } else if (res.status === 401 || res.status === 403) {
      throw new Error(`HTTP ${res.status}: ${rawText.slice(0, 300)}`);
    } else if (res.status !== 404 && res.status !== 405 && !/^\s*<!doctype|^\s*<html/i.test(rawText)) {
      throw new Error(`HTTP ${res.status}: ${rawText.slice(0, 300)}`);
    }

    // Fallback for OpenAI-compatible hubs that expose image models via /chat/completions
    const chatRes = await fetch(`${check.url}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.imageModel,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: controller.signal,
    });
    const chatLatency = Date.now() - startedAt;
    const chatRaw = await chatRes.text();
    if (!chatRes.ok) {
      throw new Error(`HTTP ${chatRes.status}: ${chatRaw.slice(0, 300)}`);
    }

    const chatData = safeParseUpstreamJson<{
      choices?: Array<{ message?: { content?: string } }>;
    }>(chatRaw, chatRes.status);
    const content = chatData.choices?.[0]?.message?.content ?? '';
    const extracted = extractImageUrlFromText(content);
    if (extracted) {
      return { imageUrl: extracted, latencyMs: chatLatency };
    }

    throw new Error('图片模型未返回有效图片 URL 或 Base64 数据');
  } finally {
    clearTimeout(timeout);
  }
}
