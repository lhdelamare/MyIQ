import { config } from '../config';
import { getSetting } from '../db/database';

export interface AsaasConfig {
  env: 'sandbox' | 'production';
  apiKey: string;
  webhookToken: string;
  baseUrl: string;
  isConfigured: boolean;
}

export function getAsaasConfig(): AsaasConfig {
  const env = (getSetting('asaas_env', config.asaas.env) || 'sandbox') as 'sandbox' | 'production';
  const apiKey = (getSetting('asaas_api_key', config.asaas.apiKey) || '').trim();
  const webhookToken = (
    getSetting('asaas_webhook_token', config.asaas.webhookToken) || config.asaas.webhookToken
  ).trim();
  const baseUrl =
    env === 'production'
      ? 'https://api.asaas.com/v3'
      : 'https://sandbox.asaas.com/api/v3';

  return {
    env,
    apiKey,
    webhookToken,
    baseUrl,
    isConfigured: apiKey.length > 10,
  };
}

async function asaasFetch<T>(
  cfg: AsaasConfig,
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const res = await fetch(`${cfg.baseUrl}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      access_token: cfg.apiKey,
      'User-Agent': 'Cogniva-MVP/1.0',
      ...(options.headers || {}),
    },
  });

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!res.ok) {
    const errMsg =
      data?.errors?.[0]?.description ||
      data?.message ||
      `Erro na API do Asaas (HTTP ${res.status})`;
    throw new Error(errMsg);
  }

  return data as T;
}

export async function createOrFindAsaasCustomer(input: {
  name: string;
  email: string;
  cpfCnpj: string;
  mobilePhone?: string;
}): Promise<string> {
  const cfg = getAsaasConfig();
  const cleanCpf = input.cpfCnpj.replace(/\D/g, '');

  // Try to find existing customer by CPF/CNPJ first
  if (cleanCpf) {
    const list = await asaasFetch<{ data?: Array<{ id: string }> }>(
      cfg,
      `/customers?cpfCnpj=${encodeURIComponent(cleanCpf)}`
    );
    if (list.data && list.data.length > 0) {
      return list.data[0].id;
    }
  }

  const created = await asaasFetch<{ id: string }>(cfg, '/customers', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name,
      email: input.email,
      cpfCnpj: cleanCpf,
      mobilePhone: input.mobilePhone ? input.mobilePhone.replace(/\D/g, '') : undefined,
      notificationDisabled: false,
    }),
  });

  return created.id;
}

export interface AsaasPaymentResponse {
  id: string;
  status: string;
  value: number;
  billingType: string;
  invoiceUrl?: string;
  bankSlipUrl?: string;
}

export async function createAsaasPayment(input: {
  customerId: string;
  billingType: 'PIX' | 'CREDIT_CARD' | 'BOLETO' | 'UNDEFINED';
  value: number;
  description: string;
  externalReference: string;
  successUrl?: string;
}): Promise<AsaasPaymentResponse> {
  const cfg = getAsaasConfig();
  const dueDate = new Date();
  dueDate.setDate(dueDate.getDate() + 2);
  const dueDateStr = dueDate.toISOString().split('T')[0];

  const payload: Record<string, unknown> = {
    customer: input.customerId,
    billingType: input.billingType,
    value: Number(input.value.toFixed(2)),
    dueDate: dueDateStr,
    description: input.description,
    externalReference: input.externalReference,
  };

  if (input.successUrl && input.successUrl.startsWith('https://')) {
    payload.callback = {
      successUrl: input.successUrl,
      autoRedirect: true,
    };
  }

  return asaasFetch<AsaasPaymentResponse>(cfg, '/payments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function getAsaasPixQrCode(
  asaasPaymentId: string
): Promise<{ encodedImage: string; payload: string; expirationDate?: string }> {
  const cfg = getAsaasConfig();
  return asaasFetch(cfg, `/payments/${encodeURIComponent(asaasPaymentId)}/pixQrCode`);
}

export async function getAsaasPayment(asaasPaymentId: string): Promise<AsaasPaymentResponse> {
  const cfg = getAsaasConfig();
  return asaasFetch<AsaasPaymentResponse>(
    cfg,
    `/payments/${encodeURIComponent(asaasPaymentId)}`
  );
}

export function mapAsaasStatusToLocal(
  asaasStatus: string
): 'pending' | 'paid' | 'failed' | 'refunded' | 'cancelled' {
  const upper = (asaasStatus || '').toUpperCase();
  if (['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(upper)) {
    return 'paid';
  }
  if (['REFUNDED', 'REFUND_REQUESTED', 'CHARGEBACK_REQUESTED'].includes(upper)) {
    return 'refunded';
  }
  if (['OVERDUE', 'DUNNING_REQUESTED'].includes(upper)) {
    return 'failed';
  }
  if (['DELETED', 'CANCELLED'].includes(upper)) {
    return 'cancelled';
  }
  return 'pending';
}
