import type Database from 'better-sqlite3';
import type { Migration } from './001_initial_schema';

const DEFAULT_TEMPLATES = [
  {
    id: 'tpl-post-test-immediate',
    name: 'Resultado imediato após o teste',
    subject: '{{primeiro_nome}}, seu resultado da {{plataforma}} está pronto!',
    body_html: `<p>Olá, <strong>{{nome}}</strong>!</p>
<p>Você concluiu a avaliação cognitiva na <strong>{{plataforma}}</strong> e acertou <strong>{{acertos}} de {{total_perguntas}}</strong> questões ({{percentual}}), ficando na faixa interna <strong>{{classificacao}}</strong>.</p>
<p>O seu <strong>Relatório Completo em PDF</strong> — com pontuação ponderada, gráficos das 5 habilidades, análise por dificuldade e recomendações práticas — já está pronto para desbloqueio por apenas <strong>{{preco_relatorio}}</strong>.</p>
<div data-cta-button="payment" style="text-align:center;margin:28px 0;">
  <a href="{{link_pagamento}}" style="display:inline-block;background-color:#7C3AED;color:#FFFFFF;font-weight:700;font-size:15px;text-decoration:none;padding:14px 28px;border-radius:10px;">Desbloquear meu Relatório Completo</a>
</div>
<p style="font-size:13px;color:#64748B;">Você também pode revisar seu resultado básico gratuito a qualquer momento <a href="{{link_resultado}}" style="color:#7C3AED;">clicando aqui</a>.</p>`,
    trigger_event: 'test_completed',
    delay_value: 0,
    delay_unit: 'immediate',
    payment_condition: 'unpaid_only',
    active: 1,
  },
  {
    id: 'tpl-unpaid-2days',
    name: 'Lembrete: 2 dias após o teste sem pagamento',
    subject: '{{primeiro_nome}}, seu relatório completo ainda está reservado',
    body_html: `<p>Olá, <strong>{{nome}}</strong>!</p>
<p>Há 2 dias você concluiu sua avaliação na <strong>{{plataforma}}</strong> ({{acertos}}/{{total_perguntas}} acertos — {{percentual}}).</p>
<p>Notamos que você ainda não desbloqueou o seu <strong>Relatório Avançado em PDF</strong> com o mapa detalhado nas cinco áreas cognitivas e plano de exercícios.</p>
<div data-cta-button="payment" style="text-align:center;margin:28px 0;">
  <a href="{{link_pagamento}}" style="display:inline-block;background-color:#7C3AED;color:#FFFFFF;font-weight:700;font-size:15px;text-decoration:none;padding:14px 28px;border-radius:10px;">Acessar pagamento do meu relatório</a>
</div>
<p style="font-size:13px;color:#64748B;">O link acima leva diretamente ao pagamento seguro da sua avaliação.</p>`,
    trigger_event: 'test_completed',
    delay_value: 2,
    delay_unit: 'days',
    payment_condition: 'unpaid_only',
    active: 1,
  },
  {
    id: 'tpl-paid-1day',
    name: 'Acompanhamento: 1 dia após o pagamento',
    subject: 'Tudo certo com seu Relatório Completo da {{plataforma}}, {{primeiro_nome}}?',
    body_html: `<p>Olá, <strong>{{nome}}</strong>!</p>
<p>Obrigado por adquirir o seu <strong>Relatório Avançado</strong> na <strong>{{plataforma}}</strong>.</p>
<p>Passamos para lembrar que o seu relatório interativo e o download do PDF completo continuam disponíveis sempre que quiser consultar na sua área do usuário.</p>
<div data-cta-button="report" style="text-align:center;margin:28px 0;">
  <a href="{{link_relatorio}}" style="display:inline-block;background-color:#0B1120;color:#FFFFFF;font-weight:700;font-size:15px;text-decoration:none;padding:14px 28px;border-radius:10px;">Abrir meu Relatório Completo</a>
</div>
<p style="font-size:13px;color:#64748B;">Se precisar de ajuda, basta responder a este e-mail.</p>`,
    trigger_event: 'payment_confirmed',
    delay_value: 1,
    delay_unit: 'days',
    payment_condition: 'paid_only',
    active: 1,
  },
];

export const migration007EmailAutomation: Migration = {
  version: 7,
  name: '007_email_automation',
  up(db: Database.Database) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS email_templates (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        subject TEXT NOT NULL,
        body_html TEXT NOT NULL,
        trigger_event TEXT NOT NULL CHECK (trigger_event IN ('test_completed', 'payment_confirmed')),
        delay_value INTEGER NOT NULL DEFAULT 0 CHECK (delay_value >= 0),
        delay_unit TEXT NOT NULL DEFAULT 'immediate' CHECK (delay_unit IN ('immediate', 'minutes', 'hours', 'days')),
        payment_condition TEXT NOT NULL DEFAULT 'any' CHECK (payment_condition IN ('any', 'unpaid_only', 'paid_only')),
        active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE INDEX IF NOT EXISTS idx_email_templates_active_trigger
        ON email_templates(active, trigger_event);

      CREATE TABLE IF NOT EXISTS email_logs (
        id TEXT PRIMARY KEY,
        template_id TEXT NOT NULL,
        result_id TEXT NOT NULL,
        user_id TEXT,
        recipient_email TEXT NOT NULL,
        subject TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('sent', 'failed', 'skipped')),
        error_message TEXT DEFAULT '',
        sent_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(template_id, result_id),
        FOREIGN KEY (template_id) REFERENCES email_templates(id) ON DELETE CASCADE,
        FOREIGN KEY (result_id) REFERENCES results(id) ON DELETE CASCADE,
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
      );

      CREATE INDEX IF NOT EXISTS idx_email_logs_sent_at ON email_logs(sent_at DESC);
      CREATE INDEX IF NOT EXISTS idx_email_logs_template ON email_logs(template_id);
    `);

    const insertTemplate = db.prepare(`
      INSERT OR IGNORE INTO email_templates (
        id, name, subject, body_html, trigger_event, delay_value, delay_unit, payment_condition, active
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const tpl of DEFAULT_TEMPLATES) {
      insertTemplate.run(
        tpl.id,
        tpl.name,
        tpl.subject,
        tpl.body_html,
        tpl.trigger_event,
        tpl.delay_value,
        tpl.delay_unit,
        tpl.payment_condition,
        tpl.active
      );
    }

    // Default SMTP settings (disabled until admin configures SMTP credentials)
    const insertSetting = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    const smtpDefaults: Array<[string, string]> = [
      ['smtp_enabled', '0'],
      ['smtp_host', ''],
      ['smtp_port', '587'],
      ['smtp_secure', '0'],
      ['smtp_user', ''],
      ['smtp_pass', ''],
      ['smtp_from_name', 'IQ Test'],
      ['smtp_from_email', ''],
      ['smtp_reply_to', ''],
    ];
    for (const [k, v] of smtpDefaults) {
      insertSetting.run(k, v);
    }
  },
};
