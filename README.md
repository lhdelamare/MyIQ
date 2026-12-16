# Cogniva — Plataforma de Avaliação Cognitiva e Raciocínio Lógico

MVP completo, simples, comercializável e fácil de manter para avaliação de raciocínio lógico, matrizes visuais, sequências visuais, raciocínio espacial e raciocínio numérico, com relatório avançado interativo (Recharts), relatório profissional de 6 páginas em PDF (PDFKit), painel administrativo completo e checkout integrado ao **Asaas**.

> **Nota Informativa e Recreativa:** A avaliação da Cogniva possui caráter exclusivamente informativo e recreativo. Não constitui teste de QI cientificamente validado, avaliação psicológica ou diagnóstico clínico.

---

## Stack

- **Frontend:** Vite, React, TypeScript, Tailwind CSS, shadcn/ui (Radix UI), React Router, Recharts.
- **Backend:** Node.js, Express, TypeScript, SQLite local (`better-sqlite3`), JWT em cookies `HttpOnly`, `bcrypt`, `helmet`, `express-rate-limit`, `multer`, PDFKit.
- **Pagamentos:** Asaas API v3 (PIX, Cartão/Checkout, Boleto e Webhooks), com modo demonstração local automático quando `ASAAS_API_KEY` está vazia.

---

## 1. Como Instalar as Dependências

Pré-requisitos: **Node.js 20+** e **npm 10+**.

```bash
# Instalação automatizada (cria .env, instala dependências, roda migrations, seed e build)
chmod +x scripts/setup.sh scripts/backup.sh scripts/restore.sh
./scripts/setup.sh
```

Ou manualmente:

```bash
npm run install:all
```

---

## 2. Como Configurar o Arquivo `.env`

Copie o modelo e edite os valores:

```bash
cp .env.example .env
```

Principais variáveis:

| Variável | Descrição |
|---|---|
| `NODE_ENV` | `development` ou `production` |
| `PORT` | Porta do backend Express (padrão `3001`) |
| `APP_URL` | URL pública da aplicação (ex.: `https://seu-dominio.com.br`) |
| `JWT_SECRET` | Chave secreta forte (mín. 32 caracteres aleatórios em produção) |
| `DATABASE_PATH` | Caminho do SQLite relativo a `backend/` (padrão `./data/database.db`) |
| `ASAAS_ENV` | `sandbox` ou `production` |
| `ASAAS_API_KEY` | Chave da API do Asaas (vazia = modo demonstração local) |
| `ASAAS_WEBHOOK_TOKEN` | Token secreto validado no header `asaas-access-token` |
| `ADMIN_NAME` / `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Credenciais do primeiro administrador |

---

## 3. Como Criar o Banco de Dados

O banco SQLite local fica em `backend/data/database.db` com `foreign_keys = ON`, `WAL mode` e `busy_timeout = 5000`. As migrations versionadas (`v1` a `v6`) rodam automaticamente ao iniciar o servidor ou manualmente via:

```bash
npm run migrate   # Aplica todas as migrations pendentes
npm run seed      # Insere 40 perguntas originais (12/8/8/6/6) + conta demo (dev)
```

---

## 4. Como Cadastrar o Primeiro Administrador

Defina as variáveis de ambiente (no `.env` ou diretamente no comando) e execute:

```bash
ADMIN_NAME="Seu Nome" \
ADMIN_EMAIL="admin@seu-dominio.com.br" \
ADMIN_PASSWORD="SuaSenhaForte@2026" \
npm run create-admin
```

---

## 5. Como Importar e Gerenciar Perguntas

1. Acesse `/admin/questions` com sua conta de administrador.
2. Clique em **Importar JSON** para enviar um arquivo `.json` ou colar o conteúdo.
3. Formato aceito (cada questão exige 4 alternativas distintas, categoria válida entre as 5, dificuldade `1` a `5`, formato `text_text` | `visual_text` | `visual_visual` e explicação):

```json
{
  "questions": [
    {
      "category": "numerical_reasoning",
      "difficulty": 2,
      "questionType": "text_text",
      "questionText": "Complete a sequência: 4, 8, 12, 16, ?",
      "questionImage": null,
      "options": [
        { "optionText": "18", "optionImage": null },
        { "optionText": "20", "optionImage": null },
        { "optionText": "22", "optionImage": null },
        { "optionText": "24", "optionImage": null }
      ],
      "correctIndex": 1,
      "explanation": "Soma constante de +4 a cada termo.",
      "active": true
    }
  ]
}
```

Você também pode usar **Exportar JSON** em `/admin/questions` para baixar um modelo completo com todas as perguntas cadastradas.

---

## 6. Como Configurar o Gateway de Pagamentos (Asaas)

> Este MVP utiliza o **Asaas** como gateway de checkout (conforme a stack do projeto). Caso no futuro deseje trocar para outro provedor (como Stripe), basta substituir o módulo isolado `backend/src/services/asaas.ts` e o webhook em `backend/src/routes/checkout.ts`.

1. Crie uma conta em [sandbox.asaas.com](https://sandbox.asaas.com) (testes) ou [asaas.com](https://www.asaas.com) (produção).
2. Gere uma **Chave de API** e informe em `ASAAS_API_KEY` no `.env` ou diretamente em `/admin/settings`.
3. No painel do Asaas, configure o **Webhook** para:
   - **URL:** `https://seu-dominio.com.br/api/webhooks/asaas`
   - **Header de autenticação:** `asaas-access-token` com o valor de `ASAAS_WEBHOOK_TOKEN`.
   - **Eventos:** `PAYMENT_CONFIRMED`, `PAYMENT_RECEIVED`, `PAYMENT_REFUNDED`, `PAYMENT_OVERDUE`, `PAYMENT_DELETED`.

---

## 7. Como Executar em Desenvolvimento

O Vite encaminha automaticamente `/api` e `/uploads` para o Express (`:3001`), e o backend aplica migrations e seed automaticamente:

```bash
npm run dev
```

- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:3001/api/health`
- **Testes unitários:** `npm test`
- **Testes completos (unitários + E2E):** `npm run test:all`

---

## 8. Como Publicar em Produção (VPS Linux com Node.js, PM2 e Nginx + HTTPS)

1. **Instale Node.js 20+, PM2, Nginx e Certbot na VPS (Ubuntu/Debian):**
   ```bash
   sudo apt update && sudo apt install -y nginx certbot python3-certbot-nginx
   sudo npm install -g pm2
   ```
2. **Clone o projeto, configure `.env` de produção e gere o build:**
   ```bash
   cp .env.example .env
   # Edite .env: NODE_ENV=production, APP_URL=https://seu-dominio.com.br, JWT_SECRET forte, ASAAS_API_KEY
   npm run install:all
   npm run migrate
   npm run seed
   npm run create-admin
   npm run build
   ```
3. **Inicie o processo único com PM2 (Express servindo API + `frontend/dist`):**
   ```bash
   pm2 start deploy/ecosystem.config.cjs
   pm2 save
   pm2 startup
   ```
4. **Configure o Nginx + HTTPS:**
   ```bash
   sudo cp deploy/nginx.conf.example /etc/nginx/sites-available/cogniva
   # Substitua seu-dominio.com.br no arquivo
   sudo ln -s /etc/nginx/sites-available/cogniva /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d seu-dominio.com.br -d www.seu-dominio.com.br
   ```

Logs de erros da aplicação ficam em `backend/logs/error.log` e logs do PM2 em `backend/logs/pm2-*.log`.

---

## 9. Como Realizar e Restaurar Backups

O script de backup utiliza a API online do `better-sqlite3` (`db.backup()`), garantindo um snapshot **100% consistente** mesmo em modo WAL com a aplicação em execução, e empacota o banco junto com `backend/uploads`.

### Gerar Backup
```bash
npm run backup
# Gera: backups/cogniva-backup-YYYYMMDD-HHMMSS.tar.gz
```

Para automatizar diariamente via `cron` (ex.: às 03:00):
```cron
0 3 * * * cd /var/www/cogniva && /usr/bin/bash scripts/backup.sh /var/backups/cogniva >> /var/log/cogniva-backup.log 2>&1
```

### Restaurar Backup
```bash
pm2 stop cogniva
./scripts/restore.sh backups/cogniva-backup-YYYYMMDD-HHMMSS.tar.gz
pm2 start cogniva
```
