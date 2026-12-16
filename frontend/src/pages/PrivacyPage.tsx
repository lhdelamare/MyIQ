import { Layout } from '@/components/Layout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export function PrivacyPage() {
  return (
    <Layout>
      <div className="container max-w-3xl py-10 sm:py-14">
        <Badge className="mb-3">Privacidade & LGPD</Badge>
        <h1 className="text-3xl font-extrabold text-navy-900">Política de Privacidade</h1>
        <p className="mt-2 text-sm text-slate-500">Última atualização: 2026</p>

        <Card className="mt-6">
          <CardContent className="prose prose-slate max-w-none space-y-5 p-6 text-sm leading-relaxed text-slate-700 sm:p-8">
            <section>
              <h2 className="text-lg font-bold text-navy-900">1. Coleta de Dados</h2>
              <p>
                A plataforma IQ Test coleta apenas os dados estritamente necessários para fornecer
                sua avaliação cognitiva, emitir relatórios personalizados e processar pagamentos de
                forma segura: nome, endereço de e-mail, respostas às questões do teste e, no
                momento do pagamento, CPF/CNPJ e telefone exigidos pelo intermediador financeiro
                Asaas.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-navy-900">2. Finalidade do Tratamento</h2>
              <p>
                Utilizamos suas informações exclusivamente para: (a) calcular seus resultados de
                raciocínio lógico; (b) gerar seu relatório completo em tela e em formato PDF; (c)
                manter seu histórico disponível em sua conta; e (d) processar cobranças e emitir
                comprovantes via Asaas.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-navy-900">3. Compartilhamento e Segurança</h2>
              <p>
                Não vendemos nem compartilhamos seus dados pessoais com terceiros para fins
                publicitários. Dados de pagamento são transmitidos diretamente ao gateway Asaas em
                ambiente criptografado. Senhas de acesso são armazenadas exclusivamente em formato
                hash (bcrypt).
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-navy-900">4. Seus Direitos (LGPD)</h2>
              <p>
                Em conformidade com a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), você
                pode solicitar a qualquer momento a atualização, portabilidade ou exclusão dos seus
                dados pessoais através da página de Perfil ou entrando em contato com nosso
                suporte.
              </p>
            </section>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
