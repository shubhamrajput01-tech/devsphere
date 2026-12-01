export async function api<T = unknown>(path: string, options?: RequestInit): Promise<T> {
  let response: Response;
  const isFormData = typeof FormData !== "undefined" && options?.body instanceof FormData;
  try {
    response = await fetch(path, {
      ...options,
      headers: {
        ...(options?.body && !isFormData ? { "Content-Type": "application/json" } : {}),
        ...options?.headers,
      },
    });
  } catch {
    throw new Error("Cannot reach the DevSphere server. Start the API with npm run api and try again.");
  }

  const text = await response.text();
  let body: { data?: T; error?: { message?: string } } = {};
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      if (!response.ok) {
        const hint = response.status >= 500
          ? " The DevSphere API may not be running — start it with npm run api."
          : "";
        throw new Error(`Request failed (${response.status}).${hint}`);
      }
      throw new Error("The server returned an unreadable response.");
    }
  }

  if (!response.ok) {
    if (response.status === 401 && typeof window !== "undefined" && !path.startsWith("/api/auth/")) {
      window.location.assign("/login");
    }
    throw new Error(body.error?.message || `Request failed (${response.status}).`);
  }

  return body.data as T;
}

export function post<T = unknown>(path: string, data: unknown) {
  return api<T>(path, { method: "POST", body: JSON.stringify(data) });
}

export function patch<T = unknown>(path: string, data: unknown) {
  return api<T>(path, { method: "PATCH", body: JSON.stringify(data) });
}

export function remove<T = unknown>(path: string) {
  return api<T>(path, { method: "DELETE" });
}

export function upload<T = unknown>(path: string, data: FormData) {
  return api<T>(path, { method: "POST", body: data });
}
