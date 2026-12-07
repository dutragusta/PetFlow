# Arquitetura do PetFlow

A implementação atende uma equipe pequena por estabelecimento. Usa React, Vite, TypeScript, Tailwind, componentes no padrão shadcn construídos com Radix, Lucide, React Router, TanStack Query, React Hook Form e Zod. O frontend opera em português, em BRL com centavos inteiros e no fuso America/Sao_Paulo. Rotas com hash permitem hospedar a demonstração como arquivos estáticos.

## Atendimento

```mermaid
flowchart TD
  W["WhatsApp Cloud API"] --> E["Webhook e fila"]
  S["Simulador"] --> A["Assistente"]
  E --> A
  A --> M["Regras e estado"]
  M --> E
```

A Meta entrega mensagens e eventos. O webhook valida a assinatura do corpo bruto, aceita apenas números cadastrados e guarda a chave única antes de retornar HTTP 200. Um worker consome a fila em segundo plano, com reserva temporária do evento e tentativas limitadas. O painel recebe o número de revisão pelo Realtime e busca os dados em rota autenticada.

O modo demonstração passa o mesmo formato de mensagem ao mesmo assistente e usa as mesmas funções de negócios. A persistência acontece em `localStorage`. O Web Locks API, quando disponível, serializa escritas da demonstração dentro da mesma origem. Eventos `storage` sincronizam outras abas. A fila local identifica cada item como simulado no histórico e processa atrasados enquanto a aplicação está aberta.

O assistente recebe o remetente do webhook, associa tutor e pets e mantém sessão, intenção e preenchimento parcial. O modelo opcional classifica uma mensagem curta e retorna uma intenção validada por enumeração. A linguagem exibida e as operações vêm do código. O modelo nunca possui acesso ao banco, aos parâmetros administrativos ou às ferramentas de execução. Na ausência do provedor, o interpretador local permanece ativo.

### Operações estruturadas

| Operação                        | Implementação                                        | Autorização                                              |
| ------------------------------- | ---------------------------------------------------- | -------------------------------------------------------- |
| Identificar tutor e pets        | Telefone normalizado e IDs do cadastro               | Escopo do contato remetente                              |
| Cadastrar tutor, pet e endereço | Esquemas Zod e verificação de duplicidade            | Escopo do contato remetente                              |
| Consultar preços                | Catálogo, porte, raça e pelagem                      | Serviços ativos                                          |
| Consultar agenda e transporte   | `availability` e `quote`                             | Pet do remetente, regra cadastral e disponibilidade      |
| Consultar pacotes e status      | `packageBalance` e histórico do pet                  | Tutoria pelo número verificado                           |
| Criar ou reagendar              | `book` com resumo específico e confirmação explícita | Política da loja, validação de preço e corrida de agenda |
| Cancelar                        | `setStatus` após identificar atendimento e confirmar | Titular, prazo e etapa operacional                       |
| Renovação e transferência       | Pendência na caixa de entrada                        | Equipe confirma pagamento ou regras                      |

O sistema vincula o “sim” ao resumo calculado. O motor recalcula preço, serviços, intervalos, motorista e pacote antes de confirmar. Mudanças relevantes exigem um novo resumo. O identificador da mensagem garante idempotência da resposta. O banco registra ações críticas, o resultado dos envios e os erros do provedor.

## Agenda e estoque de créditos

```mermaid
flowchart TD
  P["Proposta de horário"] --> V["Validar regras"]
  V --> C{"Revisão ainda atual?"}
  C -->|Sim| G["Gravar reserva e fila"]
  C -->|Mudou| V
  G --> R["Atualizar painel"]
```

- O horário só fica reservado na confirmação. Se a revisão mudou entre leitura e gravação, o servidor reaplica o comando nas informações atualizadas. Reservas simultâneas incompatíveis concorrem na mesma linha do PostgreSQL. O débito de crédito, o estado do atendimento e os envios associados são gravados no mesmo commit.
- A busca é reservada antes do atendimento e a entrega começa após a duração prevista. O motorista fica indisponível para serviços nesses dois intervalos. Cada profissional pode executar uma atividade de cada vez. A capacidade do serviço pode ser mais restritiva.
- Um pacote vinculado tem o crédito comprometido na reserva. A conclusão baixa exatamente um crédito compatível, válido e disponível. Cancelamento libera o comprometimento. Estornos são lançamentos separados e exigem perfil administrador.
- Pagamento é registrado em centavos, permite parcelas parciais, limita a soma ao saldo e evita recobrar um serviço coberto pelo pacote.

## Organização e segurança

O banco usa tabelas relacionais para estabelecimentos, membros, revisões, eventos e gastos de IA. Para este volume, agenda, cadastros, caixa, créditos, transporte e outbox ficam em um documento JSONB privado por organização. A migração restringe o acesso direto e aplica RLS aos sinais de revisão. A função de commit compara e atualiza a revisão e publica o novo sinal na mesma transação. O servidor verifica a associação e o perfil para cada chamada. O documento reduz a superfície de alterações concorrentes nesta escala e exige atenção ao crescimento e à retenção. Consultas analíticas de grande volume justificariam tabelas relacionais para esses registros.

Credenciais da Meta, IA e Supabase ficam no backend. O frontend recebe somente chave pública e identificador do estabelecimento. Webhooks têm limite de corpo, controle de frequência e proteção contra repetição. O atendimento humano suspende respostas automáticas da conversa. A mudança de modo espera um envio automático já em trânsito terminar, e respostas pendentes são descartadas quando a equipe assume. Falhas de rede com resultado incerto ficam disponíveis para revisão, evitando reenvio cego.

### Referências de interação

- Agenda, caixa, histórico e pacotes como rotinas diárias do [Patinha](https://patinhapet.app.br/).
- Caixa com fila, responsável e continuidade por contato conforme as referências funcionais do [Chatwoot](https://www.chatwoot.com/hc/user-guide/articles/1677482414-adding-agents).
- Disponibilidade calculada com duração, bloqueios, incrementos e regras de intervalo conforme práticas do [Calendly](https://calendly.com/help/how-to-fine-tune-your-availability-settings).
- Integração conversacional de texto, status, modelos e webhooks pela [WhatsApp Business Platform](https://developers.facebook.com/docs/whatsapp/).

## Limites desta versão

- Regras determinísticas cobrem texto em português e as operações de agenda. Áudio, anexos e outros formatos são encaminhados como indicação à equipe, sem visualização do conteúdo. A IA alternativa classifica intenções e tem alcance menor para mensagens longas ou com múltiplos pedidos.
- A interface mantém uma conversa por telefone e estado de atendimento. O histórico mantém notas e mensagens. Resumo semântico, gestão de anexos, imagem do pet, fidelidade por pontos e personalização de logotipo e cores por organização ainda estão pendentes.
- Os serviços adicionais podem ser cadastrados e agendados como serviços próprios. A composição de vários serviços no mesmo atendimento, orçamento manual fora do catálogo e encaixe que ultrapasse bloqueios automáticos estão pendentes.
- Os modelos Meta são configurados por variável no servidor depois de aprovados na Meta. O sistema usa um intervalo fixo de 8h às 20h para notificações automáticas em produção. Regras mais granulares de horários e mensagens podem ser adicionadas sem alterar a agenda.
- O painel mede reservas, cancelamentos, fila humana e falhas observáveis. Medidas como interrupções evitadas, tempo médio, conversas resolvidas e retenção comercial exigem instrumentação adicional ou linha de base.
- Meta, autenticação compartilhada em Supabase hospedado, inferência real com as três APIs e instalação em aparelhos físicos precisam da homologação descrita no guia de produção. O relatório identifica os cenários efetivamente executados.
