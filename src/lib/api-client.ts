export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL ?? "http://127.0.0.1:8000"
).replace(/\/+$/, "");

type ApiEnvelope<T> = {
  error: boolean;
  Message: string;
  data: T;
};

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  } catch {
    throw new ApiError(
      "Could not reach the backend. Make sure the Django server is running.",
      0,
    );
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // A non-JSON response is handled by the fallback message below.
  }

  const envelope = body as Partial<ApiEnvelope<T>> | null;

  if (!response.ok || envelope?.error) {
    const fallback =
      response.status >= 500
        ? "The backend ran into an unexpected error. Please try again."
        : `Request failed (${response.status}).`;
    throw new ApiError(
      typeof envelope?.Message === "string" && envelope.Message
        ? envelope.Message
        : fallback,
      response.status,
    );
  }

  if (!envelope || !("data" in envelope)) {
    throw new ApiError("The backend returned an unexpected response.", response.status);
  }

  return envelope.data as T;
}
