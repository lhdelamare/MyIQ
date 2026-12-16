# Configuração do Webhook do Asaas — IQ Test

Sim! O webhook do Asaas é o que avisa automaticamente o servidor do **IQ Test** assim que o cliente paga (PIX, Cartão ou Boleto), liberando o relatório completo, disparando o e-mail pós-pagamento (se configurado) e redirecionando o cliente automaticamente para o relatório.

---

## 1. URL do Webhook para colocar no Asaas

Em produção (com seu domínio HTTPS):

```text
https://SEU-DOMINIO.com.br/api/webhooks/asaas
```

*(Substitua `SEU-DOMINIO.com.br` pelo domínio real onde o site está hospedado. O endpoint alternativo `/api/checkout/webhook/asaas` também funciona.)*

> **Importante:** O Asaas exige uma URL pública **HTTPS** (não aceita `http://localhost`).
> Se você quiser testar o webhook rodando localmente no seu computador antes de subir para a VPS, abra um túnel HTTPS apontando para a porta `3001` (ex.: `ngrok http 3001` ou `cloudflared tunnel --url http://localhost:3001`) e use `https://SUA-URL-DO-TUNEL/api/webhooks/asaas`.

---

## 2. Dados exatos para preencher no painel do Asaas

No painel do Asaas (Sandbox ou Produção), acesse:
**Integrações → Webhooks → Adicionar Webhook**

Preencha os campos:

- **Nome:** `IQ Test - Confirmação de Pagamento`
- **URL do Webhook:** `https://SEU-DOMINIO.com.br/api/webhooks/asaas`
- **E-mail para notificações de erro:** seu e-mail administrativo
- **Versão da API:** `v3`
- **Token de autenticação (header `asaas-access-token`):**
  - Coloque **o mesmo valor** configurado em `/admin/settings` no campo **Token do Webhook (`asaas-access-token`)** (ou na variável `ASAAS_WEBHOOK_TOKEN` do `.env`).
  - Valor padrão de desenvolvimento: `cogniva-webhook-secret-local` (**troque por um segredo forte em produção!**).
- **Tipo de envio:** Sequencial (ou Não sequencial)
- **Ativo:** Sim

### Eventos de cobrança para marcar no Asaas

Marque os seguintes eventos:

- `PAYMENT_RECEIVED` *(obrigatório — libera o relatório quando o PIX/Boleto/Cartão é recebido)*
- `PAYMENT_CONFIRMED` *(obrigatório — libera o relatório quando o pagamento é confirmado)*
- `PAYMENT_RECEIVED_IN_CASH` *(opcional — confirmação manual no painel do Asaas)*
- `PAYMENT_REFUNDED` *(estorno — bloqueia novamente o relatório)*
- `PAYMENT_CHARGEBACK_REQUESTED` *(chargeback — bloqueia novamente o relatório)*
- `PAYMENT_OVERDUE` *(marca pagamento como vencido/falho)*
- `PAYMENT_DELETED` *(marca pagamento como cancelado)*

---

## 3. Configuração no painel do IQ Test (`/admin/settings`)

1. Acesse `/admin/settings` no painel administrativo.
2. Na seção **Gateway de Pagamentos (Asaas)**:
   - Escolha o **Ambiente** (`Sandbox` para testes ou `Produção` para vendas reais).
   - Cole a **Chave da API Asaas** (`$aact_...`) gerada em *Integrações → Chaves de API* no Asaas.
   - Confirme que o **Token do Webhook** é idêntico ao token cadastrado no webhook do Asaas.
   - Salve as configurações.
3. No `.env` de produção, defina `APP_URL=https://SEU-DOMINIO.com.br` (isso também ativa o redirecionamento automático do próprio checkout hospedado do Asaas via `callback.successUrl`).

---

## 4. Fluxo automático após o pagamento

1. O cliente gera o PIX / Cartão / Boleto em `/checkout/:id`.
2. Assim que o pagamento é confirmado, o **Asaas** envia um `POST` para `/api/webhooks/asaas`.
3. O backend valida o header `asaas-access-token`, localiza a cobrança (por `assas_payment_id` ou `externalReference`), marca o pagamento como **`paid`**, libera `results.is_unlocked = 1` e dispara eventuais e-mails automáticos pós-pagamento.
4. A tela `/checkout/:id` verifica o status automaticamente a cada **3 segundos** (e, no checkout hospedado do Asaas em HTTPS, o próprio Asaas também redireciona via `callback.successUrl`).
5. Assim que a liberação é detectada, o cliente é **redirecionado automaticamente** para o seu relatório completo (`/reports/:id`), com acesso imediato aos gráficos, PDF e ao Dashboard (`/dashboard`).
