import { config } from '../config';
import { getSetting } from '../db/database';
import { logError } from './logger';

export interface AsaasConfig {
  env: 'sandbox' | 'production';
  apiKey: string;
  webhookToken: string;
  baseUrl: string;
  isConfigured: boolean;
}

export class AsaasApiError extends Error {
  httpStatus: number;

  constructor(message: string, httpStatus: number) {
    super(message);
    this.name = 'AsaasApiError';
    this.httpStatus = httpStatus;
  }
}

export function getAsaasConfig(): AsaasConfig {
  const dbEnv = getSetting('asaas_env', '').trim();
  const dbApiKey = getSetting('asaas_api_key', '').trim();
  const dbWebhookToken = getSetting('asaas_webhook_token', '').trim();

  const apiKey = dbApiKey || (config.asaas.apiKey || '').trim();
  const webhookToken = dbWebhookToken || (config.asaas.webhookToken || '').trim();

  let env: 'sandbox' | 'production' =
    (dbEnv || config.asaas.env || 'sandbox') === 'production' ? 'production' : 'sandbox';

  // Auto-detect environment from official Asaas v3 key prefixes when present
  // Prevents accidental mismatch between production key ($aact_prod_...) and sandbox URL
  if (apiKey.includes('_prod_') || apiKey.startsWith('$aact_prod')) {
    env = 'production';
  } else if (apiKey.includes('_hmlg_') || apiKey.startsWith('$aact_hmlg')) {
    env = 'sandbox';
  }

  // Official Asaas API v3 URLs
  const baseUrl =
    env === 'production'
      ? 'https://api.asaas.com/v3'
      : 'https://api-sandbox.asaas.com/v3';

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
  const url = `${cfg.baseUrl}${endpoint}`;
  let res: Response;

  try {
    res = await fetch(url, {
      ...options,
      signal: AbortSignal.timeout(25000),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        access_token: cfg.apiKey,
        'User-Agent': 'IQTest-App/1.0',
        ...(options.headers || {}),
      },
    });
  } catch (err: any) {
    logError('asaas:network', err, { endpoint, baseUrl: cfg.baseUrl, env: cfg.env });
    throw new AsaasApiError(
      'Não foi possível conectar ao servidor de pagamentos Asaas. Tente novamente em instantes.',
      502
    );
  }

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text.slice(0, 300) };
  }

  if (!res.ok) {
    let errMsg =
      data?.errors?.[0]?.description ||
      data?.message ||
      `Erro na API do Asaas (HTTP ${res.status}).`;

    if (res.status === 401) {
      errMsg =
        'Chave de API do Asaas inválida ou ambiente (Sandbox/Produção) incorreto. Verifique em Admin → Configurações.';
    }

    logError('asaas:api', new Error(errMsg), {
      endpoint,
      baseUrl: cfg.baseUrl,
      env: cfg.env,
      status: res.status,
      asaasErrors: data?.errors,
    });

    throw new AsaasApiError(errMsg, res.status >= 400 && res.status < 500 ? 400 : 502);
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
    const list = await asaasFetch<{ data?: Array<{ id: string; notificationDisabled?: boolean }> }>(
      cfg,
      `/customers?cpfCnpj=${encodeURIComponent(cleanCpf)}`
    );
    if (list.data && list.data.length > 0) {
      const existing = list.data[0];
      if (!existing.notificationDisabled) {
        try {
          await asaasFetch(cfg, `/customers/${encodeURIComponent(existing.id)}`, {
            method: 'PUT',
            body: JSON.stringify({ notificationDisabled: true }),
          });
        } catch {
          // Non-fatal: proceed with charge even if notification update fails
        }
      }
      return existing.id;
    }
  }

  const cleanPhone = input.mobilePhone ? input.mobilePhone.replace(/\D/g, '') : '';

  const created = await asaasFetch<{ id: string }>(cfg, '/customers', {
    method: 'POST',
    body: JSON.stringify({
      name: input.name,
      email: input.email,
      cpfCnpj: cleanCpf,
      mobilePhone: cleanPhone || undefined,
      notificationDisabled: true,
    }),
  });

  return created.id;
}

export interface AsaasCreditCardInput {
  holderName: string;
  number: string;
  expiryMonth: string;
  expiryYear: string;
  ccv: string;
}

export interface AsaasCreditCardHolderInfoInput {
  name: string;
  email: string;
  cpfCnpj: string;
  postalCode: string;
  addressNumber: string;
  phone: string;
  mobilePhone: string;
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
  creditCard?: AsaasCreditCardInput;
  creditCardHolderInfo?: AsaasCreditCardHolderInfoInput;
  remoteIp?: string;
}): Promise<AsaasPaymentResponse> {
  const cfg = getAsaasConfig();
  const dueDate = new Date();
  if (input.billingType !== 'CREDIT_CARD') {
    dueDate.setDate(dueDate.getDate() + 2);
  }
  const dueDateStr = dueDate.toISOString().split('T')[0];

  const payload: Record<string, unknown> = {
    customer: input.customerId,
    billingType: input.billingType,
    value: Number(input.value.toFixed(2)),
    dueDate: dueDateStr,
    description: input.description,
    externalReference: input.externalReference,
  };

  if (input.billingType === 'CREDIT_CARD' && input.creditCard && input.creditCardHolderInfo) {
    payload.creditCard = {
      holderName: input.creditCard.holderName.trim(),
      number: input.creditCard.number.replace(/\D/g, ''),
      expiryMonth: input.creditCard.expiryMonth.replace(/\D/g, '').padStart(2, '0'),
      expiryYear: input.creditCard.expiryYear.replace(/\D/g, ''),
      ccv: input.creditCard.ccv.replace(/\D/g, ''),
    };
    payload.creditCardHolderInfo = {
      name: input.creditCardHolderInfo.name.trim(),
      email: input.creditCardHolderInfo.email.trim(),
      cpfCnpj: input.creditCardHolderInfo.cpfCnpj.replace(/\D/g, ''),
      postalCode: input.creditCardHolderInfo.postalCode.replace(/\D/g, ''),
      addressNumber: input.creditCardHolderInfo.addressNumber.trim(),
      phone: input.creditCardHolderInfo.phone.replace(/\D/g, ''),
      mobilePhone: input.creditCardHolderInfo.mobilePhone.replace(/\D/g, ''),
    };
    if (input.remoteIp) {
      payload.remoteIp = input.remoteIp;
    }
  }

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
