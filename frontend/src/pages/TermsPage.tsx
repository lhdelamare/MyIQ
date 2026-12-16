import { Layout } from '@/components/Layout';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export function TermsPage() {
  return (
    <Layout>
      <div className="container max-w-3xl py-10 sm:py-14">
        <Badge className="mb-3">Termos Legais</Badge>
        <h1 className="text-3xl font-extrabold text-navy-900">Termos de Uso</h1>
        <p className="mt-2 text-sm text-slate-500">Última atualização: 2026</p>

        <Card className="mt-6">
          <CardContent className="space-y-5 p-6 text-sm leading-relaxed text-slate-700 sm:p-8">
            <section className="rounded-xl border border-violet-200 bg-violet-50 p-4">
              <h2 className="text-base font-bold text-navy-900">
                1. Natureza da Avaliação (Aviso Essencial)
              </h2>
              <p className="mt-1.5">
                A avaliação disponibilizada pelo IQ Test consiste em exercícios digitais de
                raciocínio lógico, reconhecimento de padrões, sequências numéricas e pensamento
                espacial com finalidade exclusivamente educativa, recreativa e de autoconhecimento.{' '}
                <strong>
                  Esta avaliação NÃO é um teste de QI cientificamente validado, exame
                  neuropsicológico ou ferramenta de diagnóstico clínico ou ocupacional.
                </strong>
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-navy-900">2. Cadastro e Uso da Conta</h2>
              <p>
                Você é responsável pela veracidade das informações fornecidas e pela
                confidencialidade de suas credenciais de acesso. O uso indevido, cópia automatizada
                do banco de questões ou tentativa de burlar mecanismos de pagamento resultará na
                suspensão da conta.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-navy-900">3. Pagamento e Entrega Digital</h2>
              <p>
                A realização do teste e a visualização do resultado básico são gratuitas. O
                desbloqueio do relatório completo e do arquivo PDF ocorre mediante pagamento único
                processado pelo Asaas, com liberação imediata após confirmação bancária ou via PIX.
              </p>
            </section>

            <section>
              <h2 className="text-lg font-bold text-navy-900">4. Propriedade Intelectual</h2>
              <p>
                Todo o conteúdo, enunciados, ilustrações geométricas, identidade visual e códigos
                da plataforma IQ Test são de uso exclusivo da plataforma, sendo vedada sua
                reprodução comercial sem autorização prévia.
              </p>
            </section>
          </CardContent>
        </Card>
      </div>
    </Layout>
  );
}
