export class ApiError extends Error {
  status: number;
  data: any;

  constructor(message: string, status: number, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(endpoint, {
    ...options,
    credentials: 'include', // Send & receive HttpOnly JWT and anonymous session cookies
    headers,
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    throw new ApiError(
      data?.error || `Erro inesperado (HTTP ${res.status})`,
      res.status,
      data
    );
  }

  return data as T;
}

export function getPdfDownloadUrl(reportId: string): string {
  return `/api/reports/${encodeURIComponent(reportId)}/pdf`;
}

export async function uploadQuestionImage(file: File): Promise<{
  url: string;
  filename: string;
  mimeType: string;
  size: number;
}> {
  const formData = new FormData();
  formData.append('image', file);

  const res = await fetch('/api/admin/questions/upload-image', {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    throw new ApiError(data?.error || 'Erro ao enviar imagem.', res.status, data);
  }

  return data;
}
