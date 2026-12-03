export interface SafeFetchResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  errorText: string | null;
}

export async function safeFetchJson<T>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeFetchResult<T>> {
  const res = await fetch(input, init);
  const rawText = await res.text();

  let parsed: T | null = null;
  if (rawText.trim()) {
    try {
      parsed = JSON.parse(rawText) as T;
    } catch {
      const looksHtml = /^\s*<!doctype|^\s*<html/i.test(rawText);
      return {
        ok: false,
        status: res.status,
        data: null,
        errorText: looksHtml
          ? `服务端返回异常页面（HTTP ${res.status}），请稍后重试或检查后台配置`
          : `响应解析失败（HTTP ${res.status}）：${rawText.slice(0, 120)}`,
      };
    }
  }

  return {
    ok: res.ok,
    status: res.status,
    data: parsed,
    errorText: null,
  };
}
