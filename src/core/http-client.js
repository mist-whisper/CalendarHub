/**
 * src/core/http-client.js
 * 统一网络请求客户端，内置重试与错误拦截
 */

const DEFAULT_TIMEOUT_MS = 15000;

/**
 * 带有指数退避重试功能的 JSON 请求函数
 * 重试策略：只重试网络错误、5xx 和 429（限流）；4xx（401/403/404 等）重试没有意义，直接抛错。
 * 429 会优先遵守服务端返回的 Retry-After（秒）。
 * @param {string} url 请求地址
 * @param {object} options fetch 参数 (headers, method等)
 * @param {number} retries 最大重试次数
 * @param {number} delayMs 基础重试延迟 (毫秒)
 * @returns {Promise<object>} 返回解析后的 JSON 数据
 */
async function fetchJsonWithRetry(url, options = {}, retries = 3, delayMs = 1500) {
  const defaultHeaders = {
    'User-Agent': 'CalendarHub-Bot/1.0',
    'Accept': 'application/json',
    ...options.headers
  };

  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, {
        ...options,
        headers: defaultHeaders,
        // 15 秒无响应直接超时，避免请求挂住拖满整个构建
        signal: options.signal || AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
      });

      if (!response.ok) {
        const error = new Error(`HTTP 异常 [${response.status}] ${response.statusText}`);
        error.status = response.status;
        // 429：按 Retry-After 等待后可重试
        const retryAfter = response.headers.get('Retry-After');
        if (response.status === 429 && retryAfter) {
          const seconds = parseInt(retryAfter, 10);
          if (!isNaN(seconds)) error.retryAfterMs = seconds * 1000;
        }
        throw error;
      }

      return await response.json();
    } catch (error) {
      // 4xx（除 429 外）不重试：鉴权失败、不存在之类的错误重试多少次都一样
      const isRetryable = error.name === 'AbortError' || error.name === 'TypeError'
        || !error.status || error.status === 429 || error.status >= 500;
      console.warn(`[HttpClient] 请求失败 (${url}) - 尝试 ${attempt}/${retries}: ${error.message}`);

      if (!isRetryable || attempt === retries) {
        throw new Error(`[HttpClient] 最终请求失败: ${error.message}`);
      }

      // 等待后重试（指数退避：1.5s、3s、6s…；429 优先用服务端的 Retry-After）
      const waitMs = error.retryAfterMs ?? delayMs * 2 ** (attempt - 1);
      await new Promise(resolve => setTimeout(resolve, waitMs));
    }
  }
}

module.exports = {
  fetchJsonWithRetry
};
