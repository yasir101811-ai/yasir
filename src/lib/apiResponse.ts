export async function parseJsonResponse<T>(res: Response): Promise<T> {
  let data: (T & { error?: string }) | null = null;
  try {
    const body = await res.text();
    if (body.trim()) {
      data = JSON.parse(body) as T & { error?: string };
    }
  } catch {
    // Keep the HTTP status as the useful error for non-JSON server responses.
  }

  if (!res.ok) {
    throw new Error(data?.error || `Request failed with status ${res.status}`);
  }
  if (data === null) {
    throw new Error('Server returned an invalid JSON response.');
  }
  return data;
}
