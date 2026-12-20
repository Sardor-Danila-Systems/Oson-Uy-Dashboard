export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3002";
export const TOKEN_KEY = "oson_uy_token";

export class ApiAuthError extends Error {
  constructor(message = "Unauthorized") {
    super(message);
    this.name = "ApiAuthError";
  }
}

export const getToken = () =>
  typeof window === "undefined" ? "" : (window.localStorage.getItem(TOKEN_KEY) ?? "");

export const clearSession = () => {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem("oson_uy_developer_name");
};

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const token = getToken();
  const headers = new Headers(init.headers ?? {});
  if (!headers.has("Content-Type") && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
    cache: "no-store",
  });

  if (response.status === 401 || response.status === 403) {
    throw new ApiAuthError();
  }
  if (!response.ok) {
    // Показываем текст ошибки API (например, «Номер договора уже занят»), если он есть
    let message = `Request failed (${response.status})`;
    if (response.status < 500) {
      try {
        const body = (await response.json()) as { message?: string | string[] };
        if (typeof body.message === "string" && body.message) message = body.message;
        else if (Array.isArray(body.message) && body.message.length)
          message = body.message.join("; ");
      } catch {
        /* тело не JSON — оставляем код ответа */
      }
    }
    throw new Error(message);
  }
  return (await response.json()) as T;
}
