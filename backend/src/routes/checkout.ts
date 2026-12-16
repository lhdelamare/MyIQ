import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import { z } from 'zod';
import { config } from '../config';
import { db, getSetting } from '../db/database';
import { AuthRequest, canAccessSession, optionalAuth, timingSafeHashEquals } from '../middleware/auth';
import {
  AsaasApiError,
  createAsaasPayment,
  createOrFindAsaasCustomer,
  getAsaasConfig,
  getAsaasPayment,
  getAsaasPixQrCode,
  mapAsaasStatusToLocal,
} from '../services/asaas';
import { triggerImmediateEmailsForResult } from '../services/emailService';

const router = Router();

const creditCardSchema = z.object({
  holderName: z.string().trim().min(2, 'Informe o nome impresso no cartão.'),
  number: z
    .string()
    .trim()
    .refine((val) => {
      const digits = val.replace(/\D/g, '');
      return digits.length >= 13 && digits.length <= 19;
    }, 'Número do cartão inválido.'),
  expiryMonth: z
    .string()
    .trim()
    .refine((val) => {
      const n = parseInt(val.replace(/\D/g, ''), 10);
      return Number.isInteger(n) && n >= 1 && n <= 12;
    }, 'Mês de validade do cartão inválido (01 a 12).'),
  expiryYear: z
    .string()
    .trim()
    .refine((val) => {
      const digits = val.replace(/\D/g, '');
      const year = digits.length === 2 ? 2000 + parseInt(digits, 10) : parseInt(digits, 10);
      return year >= new Date().getFullYear() && year <= 2099;
    }, 'Ano de validade do cartão inválido.'),
  ccv: z
    .string()
    .trim()
    .refine((val) => {
      const digits = val.replace(/\D/g, '');
      return digits.length === 3 || digits.length === 4;
    }, 'Código de segurança (CVV) inválido.'),
  postalCode: z
    .string()
    .trim()
    .refine((val) => val.replace(/\D/g, '').length === 8, 'Informe um CEP válido (8 dígitos).'),
  addressNumber: z.string().trim().min(1, 'Informe o número do endereço de cobrança.'),
});

const createCheckoutSchema = z
  .object({
    billingType: z.enum(['PIX', 'CREDIT_CARD', 'BOLETO', 'UNDEFINED']).default('PIX'),
    customerName: z.string().trim().min(2, 'Informe seu nome completo.'),
    customerEmail: z.string().trim().email('E-mail inválido.').toLowerCase(),
    customerCpf: z
      .string()
      .trim()
      .refine((val) => {
        const digits = val.replace(/\D/g, '');
        return digits.length === 11 || digits.length === 14;
      }, 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.'),
    customerPhone: z.string().trim().optional().default(''),
    creditCard: creditCardSchema.optional(),
  })
  .superRefine((data, ctx) => {
    if (data.billingType === 'CREDIT_CARD') {
      if (!data.creditCard) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Preencha os dados do cartão de crédito para finalizar o pagamento.',
          path: ['creditCard'],
        });
      }
      const phoneDigits = (data.customerPhone || '').replace(/\D/g, '');
      if (phoneDigits.length < 10 || phoneDigits.length > 11) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Informe um telefone/WhatsApp válido com DDD para pagamento com cartão.',
          path: ['customerPhone'],
        });
      }
    }
  });

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  const raw = Array.isArray(xff) ? xff[0] : typeof xff === 'string' ? xff.split(',')[0] : req.ip || '';
  const cleaned = raw.trim().replace(/^::ffff:/, '');
  if (!cleaned || cleaned === '::1') {
    return '127.0.0.1';
  }
  return cleaned;
}

function unlockResultByPayment(paymentId: string, resultId: string): void {
  const tx = db.transaction(() => {
    db.prepare(
      `UPDATE payments
       SET status = 'paid', paid_at = COALESCE(paid_at, datetime('now')), updated_at = datetime('now')
       WHERE id = ?`
    ).run(paymentId);
    db.prepare('UPDATE results SET is_unlocked = 1 WHERE id = ?').run(resultId);
  });
  tx();
  void triggerImmediateEmailsForResult(resultId, 'payment_confirmed');
}

// Get checkout info for a result (strictly validates ownership)
router.get('/:resultId/info', optionalAuth, (req: AuthRequest, res: Response) => {
  const { resultId } = req.params;
  const row = db
    .prepare(
      `SELECT r.id, r.total_questions, r.total_time_seconds, r.report_json, r.is_unlocked, r.created_at,
              ts.user_id, ts.anonymous_token_hash
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       WHERE r.id = ?`
    )
    .get(resultId) as
    | {
        id: string;
        total_questions: number;
        total_time_seconds: number;
        report_json: string;
        is_unlocked: number;
        created_at: string;
        user_id: string | null;
        anonymous_token_hash: string | null;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Avaliação não encontrada.' });
    return;
  }

  if (!canAccessSession({ user_id: row.user_id, anonymous_token_hash: row.anonymous_token_hash }, req)) {
    res.status(403).json({ error: 'Você não tem permissão para acessar este checkout.' });
    return;
  }

  const price = parseFloat(getSetting('report_price', '29.90'));
  const originalPrice = parseFloat(getSetting('report_original_price', '59.90'));
  const asaasCfg = getAsaasConfig();
  const report = JSON.parse(row.report_json);

  const latestPayment = db
    .prepare(
      `SELECT id, asaas_session_id, assas_payment_id, billing_type, amount_cents, currency,
              status, invoice_url, pix_qr_code, pix_payload, is_demo, created_at
       FROM payments
       WHERE result_id = ?
       ORDER BY created_at DESC
       LIMIT 1`
    )
    .get(resultId) as Record<string, unknown> | undefined;

  res.json({
    attempt: {
      id: row.id,
      levelLabel: report.classification?.label || report.levelLabel || 'Desempenho',
      totalQuestions: row.total_questions,
      durationSeconds: row.total_time_seconds,
      isUnlocked: Boolean(row.is_unlocked),
      createdAt: row.created_at,
    },
    pricing: {
      amount: price,
      amountCents: Math.round(price * 100),
      originalAmount: originalPrice,
      currency: 'BRL',
    },
    asaas: {
      configured: asaasCfg.isConfigured,
      env: asaasCfg.env,
    },
    existingPayment: latestPayment || null,
  });
});

// Create payment charge (strictly validates ownership)
router.post('/:resultId/pay', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { resultId } = req.params;
  const parsed = createCheckoutSchema.safeParse(req.body);

  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Dados de cobrança inválidos.' });
    return;
  }

  const row = db
    .prepare(
      `SELECT r.id, r.session_id, r.is_unlocked, ts.user_id, ts.anonymous_token_hash
       FROM results r
       JOIN test_sessions ts ON ts.id = r.session_id
       WHERE r.id = ?`
    )
    .get(resultId) as
    | {
        id: string;
        session_id: string;
        is_unlocked: number;
        user_id: string | null;
        anonymous_token_hash: string | null;
      }
    | undefined;

  if (!row) {
    res.status(404).json({ error: 'Avaliação não encontrada.' });
    return;
  }

  if (!canAccessSession({ user_id: row.user_id, anonymous_token_hash: row.anonymous_token_hash }, req)) {
    res.status(403).json({ error: 'Você não tem permissão para pagar por esta avaliação.' });
    return;
  }

  if (row.is_unlocked) {
    res.json({ alreadyUnlocked: true, resultId: row.id });
    return;
  }

  const { billingType, customerName, customerEmail, customerCpf, customerPhone, creditCard } =
    parsed.data;
  const cleanCpf = customerCpf.replace(/\D/g, '');
  const cleanPhone = (customerPhone || '').replace(/\D/g, '');
  const amount = parseFloat(getSetting('report_price', '29.90'));
  const amountCents = Math.round(amount * 100);
  const siteName = getSetting('site_name', 'IQ Test');
  const asaasCfg = getAsaasConfig();
  const paymentLocalId = crypto.randomUUID();
  const userId = req.user?.id || row.user_id || null;

  if (req.user && !req.user.cpf && cleanCpf) {
    db.prepare("UPDATE users SET cpf = ?, updated_at = datetime('now') WHERE id = ?").run(
      cleanCpf,
      req.user.id
    );
  }

  // Real Asaas API integration
  if (asaasCfg.isConfigured) {
    try {
      const asaasCustomerId = await createOrFindAsaasCustomer({
        name: customerName,
        email: customerEmail,
        cpfCnpj: cleanCpf,
        mobilePhone: customerPhone,
      });

      if (userId) {
        db.prepare('UPDATE users SET asaas_customer_id = ? WHERE id = ?').run(
          asaasCustomerId,
          userId
        );
      }

      const normalizedExpiryYear = creditCard
        ? (() => {
            const digits = creditCard.expiryYear.replace(/\D/g, '');
            return digits.length === 2 ? `20${digits}` : digits;
          })()
        : '';

      const asaasPayment = await createAsaasPayment({
        customerId: asaasCustomerId,
        billingType,
        value: amount,
        description: `${siteName} - Relatório Cognitivo Completo (#${row.id.slice(0, 8)})`,
        externalReference: row.id,
        successUrl: `${config.appUrl}/reports/${row.id}`,
        ...(billingType === 'CREDIT_CARD' && creditCard
          ? {
              creditCard: {
                holderName: creditCard.holderName,
                number: creditCard.number,
                expiryMonth: creditCard.expiryMonth,
                expiryYear: normalizedExpiryYear,
                ccv: creditCard.ccv,
              },
              creditCardHolderInfo: {
                name: customerName,
                email: customerEmail,
                cpfCnpj: cleanCpf,
                postalCode: creditCard.postalCode,
                addressNumber: creditCard.addressNumber,
                phone: cleanPhone,
                mobilePhone: cleanPhone,
              },
              remoteIp: getClientIp(req),
            }
          : {}),
      });

      let pixQrCode = '';
      let pixPayload = '';
      if (billingType === 'PIX') {
        try {
          const pixData = await getAsaasPixQrCode(asaasPayment.id);
          pixQrCode = pixData.encodedImage || '';
          pixPayload = pixData.payload || '';
        } catch (err) {
          console.warn('[Asaas] Não foi possível obter QR Code PIX imediato:', err);
        }
      }

      const localStatus = mapAsaasStatusToLocal(asaasPayment.status);

      db.prepare(
        `INSERT INTO payments (
          id, user_id, result_id, asaas_session_id, assas_payment_id,
          amount_cents, currency, status, billing_type, invoice_url,
          pix_qr_code, pix_payload, customer_name, customer_email, customer_cpf, is_demo
        ) VALUES (?, ?, ?, ?, ?, ?, 'BRL', ?, ?, ?, ?, ?, ?, ?, ?, 0)`
      ).run(
        paymentLocalId,
        userId,
        row.id,
        asaasCustomerId,
        asaasPayment.id,
        amountCents,
        localStatus,
        billingType,
        asaasPayment.invoiceUrl || asaasPayment.bankSlipUrl || '',
        pixQrCode,
        pixPayload,
        customerName,
        customerEmail,
        cleanCpf
      );

      if (localStatus === 'paid') {
        unlockResultByPayment(paymentLocalId, row.id);
      }

      res.status(201).json({
        payment: {
          id: paymentLocalId,
          resultId: row.id,
          asaasPaymentId: asaasPayment.id,
          billingType,
          amount,
          amountCents,
          status: localStatus,
          invoiceUrl: asaasPayment.invoiceUrl || asaasPayment.bankSlipUrl || '',
          pixQrCode,
          pixPayload,
          isDemo: false,
        },
      });
      return;
    } catch (err: any) {
      const status = err instanceof AsaasApiError ? err.httpStatus : 502;
      res.status(status).json({
        error: err?.message || 'Falha ao comunicar com o gateway Asaas.',
      });
      return;
    }
  }

  // Local Demo / Sandbox simulation mode when ASAAS_API_KEY is empty
  const demoAsaasId = `pay_demo_${paymentLocalId.slice(0, 12)}`;
  const demoSessionId = `chk_demo_${paymentLocalId.slice(0, 10)}`;
  const demoPixPayload = `00020126580014BR.GOV.BCB.PIX0136iqtest-demo-${paymentLocalId.slice(0, 12)}5204000053039865405${amount.toFixed(2)}5802BR5912IQ TEST DEMO6009SAO PAULO62070503***6304ABCD`;

  db.prepare(
    `INSERT INTO payments (
      id, user_id, result_id, asaas_session_id, assas_payment_id,
      amount_cents, currency, status, billing_type, invoice_url,
      pix_qr_code, pix_payload, customer_name, customer_email, customer_cpf, is_demo
    ) VALUES (?, ?, ?, ?, ?, ?, 'BRL', 'pending', ?, '', '', ?, ?, ?, ?, 1)`
  ).run(
    paymentLocalId,
    userId,
    row.id,
    demoSessionId,
    demoAsaasId,
    amountCents,
    billingType,
    billingType === 'PIX' ? demoPixPayload : '',
    customerName,
    customerEmail,
    cleanCpf
  );

  res.status(201).json({
    payment: {
      id: paymentLocalId,
      resultId: row.id,
      asaasPaymentId: demoAsaasId,
      billingType,
      amount,
      amountCents,
      status: 'pending',
      invoiceUrl: '',
      pixQrCode: '',
      pixPayload: billingType === 'PIX' ? demoPixPayload : '',
      isDemo: true,
    },
  });
});

// Check / sync payment status (strictly validates ownership)
router.get('/payment/:paymentId/status', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { paymentId } = req.params;
  const payment = db
    .prepare(
      `SELECT p.id, p.result_id, p.assas_payment_id, p.status, p.is_demo,
              ts.user_id, ts.anonymous_token_hash
       FROM payments p
       JOIN results r ON r.id = p.result_id
       JOIN test_sessions ts ON ts.id = r.session_id
       WHERE p.id = ?`
    )
    .get(paymentId) as
    | {
        id: string;
        result_id: string;
        assas_payment_id: string;
        status: string;
        is_demo: number;
        user_id: string | null;
        anonymous_token_hash: string | null;
      }
    | undefined;

  if (!payment) {
    res.status(404).json({ error: 'Pagamento não encontrado.' });
    return;
  }

  if (!canAccessSession({ user_id: payment.user_id, anonymous_token_hash: payment.anonymous_token_hash }, req)) {
    res.status(403).json({ error: 'Você não tem permissão para consultar este pagamento.' });
    return;
  }

  let currentStatus = payment.status;
  const asaasCfg = getAsaasConfig();

  if (!payment.is_demo && currentStatus === 'pending' && asaasCfg.isConfigured && payment.assas_payment_id) {
    try {
      const remote = await getAsaasPayment(payment.assas_payment_id);
      const mapped = mapAsaasStatusToLocal(remote.status);
      if (mapped !== currentStatus) {
        currentStatus = mapped;
        if (mapped === 'paid') {
          unlockResultByPayment(payment.id, payment.result_id);
        } else {
          db.prepare("UPDATE payments SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
            mapped,
            payment.id
          );
        }
      }
    } catch {
      // Keep local status if Asaas temporarily unavailable
    }
  }

  res.json({
    id: payment.id,
    resultId: payment.result_id,
    status: currentStatus,
    unlocked: currentStatus === 'paid',
  });
});

// Demo confirmation helper (strictly validates ownership + demo flag)
router.post('/payment/:paymentId/simulate-confirm', optionalAuth, (req: AuthRequest, res: Response) => {
  const { paymentId } = req.params;
  const payment = db
    .prepare(
      `SELECT p.id, p.result_id, p.is_demo, ts.user_id, ts.anonymous_token_hash
       FROM payments p
       JOIN results r ON r.id = p.result_id
       JOIN test_sessions ts ON ts.id = r.session_id
       WHERE p.id = ?`
    )
    .get(paymentId) as
    | {
        id: string;
        result_id: string;
        is_demo: number;
        user_id: string | null;
        anonymous_token_hash: string | null;
      }
    | undefined;

  if (!payment) {
    res.status(404).json({ error: 'Pagamento não encontrado.' });
    return;
  }

  if (!canAccessSession({ user_id: payment.user_id, anonymous_token_hash: payment.anonymous_token_hash }, req)) {
    res.status(403).json({ error: 'Você não tem permissão para confirmar este pagamento.' });
    return;
  }

  if (!payment.is_demo) {
    res.status(403).json({
      error: 'Confirmação simulada permitida apenas em cobranças do modo demonstração.',
    });
    return;
  }

  unlockResultByPayment(payment.id, payment.result_id);
  res.json({
    id: payment.id,
    resultId: payment.result_id,
    status: 'paid',
    unlocked: true,
  });
});

// Official Asaas Webhook receiver (mounted at both /api/webhooks/asaas and /api/checkout/webhook/asaas)
router.post('/webhook/asaas', (req: Request, res: Response) => {
  const asaasCfg = getAsaasConfig();
  const receivedToken = String(req.headers['asaas-access-token'] || '');

  if (
    asaasCfg.webhookToken &&
    !timingSafeHashEquals(receivedToken, asaasCfg.webhookToken)
  ) {
    res.status(401).json({ error: 'Token de webhook inválido.' });
    return;
  }

  const event = String(req.body?.event || '').toUpperCase();
  const paymentObj = req.body?.payment;

  if (!paymentObj?.id && !paymentObj?.externalReference) {
    res.status(200).json({ received: true, ignored: true });
    return;
  }

  let localPayment = paymentObj?.id
    ? (db
        .prepare('SELECT id, result_id FROM payments WHERE assas_payment_id = ? LIMIT 1')
        .get(paymentObj.id) as { id: string; result_id: string } | undefined)
    : undefined;

  // Fallback: match by externalReference (= result_id) if Asaas payment ID wasn't linked yet
  if (!localPayment && paymentObj?.externalReference) {
    localPayment = db
      .prepare(
        'SELECT id, result_id FROM payments WHERE result_id = ? ORDER BY created_at DESC LIMIT 1'
      )
      .get(String(paymentObj.externalReference)) as { id: string; result_id: string } | undefined;

    if (localPayment && paymentObj?.id) {
      db.prepare(
        "UPDATE payments SET assas_payment_id = ?, updated_at = datetime('now') WHERE id = ?"
      ).run(String(paymentObj.id), localPayment.id);
    }
  }

  if (!localPayment) {
    res.status(200).json({ received: true, notFound: true });
    return;
  }

  const mappedStatus = paymentObj?.status ? mapAsaasStatusToLocal(String(paymentObj.status)) : null;

  if (
    ['PAYMENT_RECEIVED', 'PAYMENT_CONFIRMED', 'PAYMENT_RECEIVED_IN_CASH'].includes(event) ||
    mappedStatus === 'paid'
  ) {
    unlockResultByPayment(localPayment.id, localPayment.result_id);
  } else if (
    ['PAYMENT_REFUNDED', 'PAYMENT_CHARGEBACK_REQUESTED', 'PAYMENT_REFUND_IN_PROGRESS'].includes(
      event
    ) ||
    mappedStatus === 'refunded'
  ) {
    db.prepare("UPDATE payments SET status = 'refunded', updated_at = datetime('now') WHERE id = ?").run(
      localPayment.id
    );
    db.prepare('UPDATE results SET is_unlocked = 0 WHERE id = ?').run(localPayment.result_id);
  } else if (['PAYMENT_OVERDUE', 'PAYMENT_DELETED'].includes(event)) {
    const nextStatus = event === 'PAYMENT_DELETED' ? 'cancelled' : 'failed';
    db.prepare("UPDATE payments SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
      nextStatus,
      localPayment.id
    );
  }

  res.status(200).json({ received: true, resultId: localPayment.result_id });
});

export default router;
