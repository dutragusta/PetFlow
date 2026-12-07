# PetFlow

Recepção virtual e operação diária para uma equipe de banho e tosa. A conversa usa a agenda, os serviços, o preço, o transporte e os créditos do estabelecimento. O assistente confirma uma reserva depois da gravação e transfere para a equipe quando precisa de intervenção humana.

## Executar a demonstração

Requer Node.js 22.18+ e npm.

```bash
npm ci
npm run dev
```

Abra [http://localhost:5173](http://localhost:5173). O modo padrão já traz dois profissionais, 20 tutores, 25 pets e 15 atendimentos para a data inicial da demonstração. A operação fica salva neste navegador. Em **Configurações**, é possível restaurar os dados fictícios.

### Experimentar pelo simulador

1. Em **Início**, selecione **Testar atendimento**. Use a tutora fictícia Mariana Alves.
2. Envie “Quero agendar um banho para a Mel amanhã”. Se amanhã for domingo, peça a próxima segunda-feira ou informe uma data no formato DD/MM.
3. Escolha um dos horários sugeridos e diga “vocês conseguem buscar ela?” na mesma mensagem. Responda “sim” para confirmar o bairro cadastrado e novamente para confirmar o resumo.
4. Em **Agenda**, selecione a data reservada. Em **Leva e Traz**, use a mesma data e avance da busca até a chegada.
5. Abra o atendimento, inicie e marque a Mel como pronta. Em **Entregas**, marque a saída e a entrega. Finalize o atendimento e registre o pagamento da taxa de transporte.
6. Confira a movimentação em **Pacotes**, o pagamento em **Financeiro** e as mensagens simuladas em **WhatsApp**.

Para testar com um contato em atendimento humano, reative a automação pela caixa de entrada. Use **Novo cliente** no simulador para testar o cadastro conversacional.

### PWA local

```bash
npm run build
npm run server
```

Abra [http://localhost:8787](http://localhost:8787). O navegador pode instalar o app após carregar a versão de build. No iPhone, abra em Safari e use **Compartilhar → Adicionar à Tela de Início**. O cache offline guarda a interface. No modo demonstração, as operações podem continuar no navegador. Em produção, o servidor é necessário para qualquer escrita.

## Estrutura

| Caminho                | Conteúdo                                                                                          |
| ---------------------- | ------------------------------------------------------------------------------------------------- |
| `src/`                 | Interface React, agenda, caixa de entrada, simulador e regras compartilhadas                      |
| `server/`              | API Express, Supabase Auth, persistência, integração oficial com a Meta, fila e adaptadores de IA |
| `supabase/migrations/` | Estrutura PostgreSQL, permissões, RLS, revisão transacional, fila e controle de uso da IA         |
| `public/`              | Ícones originais da PWA                                                                           |
| `tests/`               | Regras de negócio, SQL executado em PostgreSQL embarcado, contratos e testes de navegador         |
| `docs/`                | Arquitetura, produção, custos e validação                                                         |

## Produção

O modo produção tem configuração independente. Comece pelo [guia de instalação e deploy](docs/PRODUCAO.md), consulte [arquitetura e limitações](docs/ARQUITETURA.md), [custos](docs/CUSTOS.md) e [relatório de testes](docs/TESTES.md).

## Comandos de qualidade

```bash
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Se Chromium já estiver disponível, defina `PLAYWRIGHT_CHROMIUM_PATH` com o caminho do executável. Os testes de navegador iniciam o backend e usam o build servido em localhost.
