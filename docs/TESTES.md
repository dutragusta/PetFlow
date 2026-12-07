# Relatório de validação

Executado em 7 de dezembro de 2026 com Node.js 24, Vitest, PostgreSQL embarcado via PGlite e Chromium 158 no Playwright. Os cenários de integração abaixo usam dados fictícios.

| Verificação                                                                | Resultado                                                                                                                |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| ESLint                                                                     | Passou                                                                                                                   |
| Build TypeScript, Vite e PWA                                               | Passou                                                                                                                   |
| Vitest                                                                     | 28 testes passaram                                                                                                       |
| Playwright                                                                 | 9 testes passaram                                                                                                        |
| Agenda, dimensões 375 × 812, 390 × 844, 430 × 932, 768 × 1024 e 1440 × 900 | Navegação validada em cinco telas centrais, sem estouro horizontal                                                       |
| Service worker e modo offline                                              | Manifesto e ícone servidos, service worker assumiu controle, demonstração reabriu offline                                |
| Fluxo no navegador                                                         | Reserva conversacional visível na agenda, pacote, transporte, preparação, entrega, baixa de crédito e pagamento          |
| Persistência                                                               | Reserva manual mantida depois de recarregar                                                                              |
| PostgreSQL                                                                 | Migração aplicada, RLS por organização, acesso direto do cliente negado, revisão concorrente e fila sem duplicidade      |
| Contrato Meta                                                              | Corpo assinado, evento repetido, janela de atendimento, processamento de status e resultado incerto exercitados em teste |
| IA                                                                         | Resposta fora do esquema rejeitada e falha de provedor exercitada com motor local                                        |

## Cenários cobertos

- Tutor existente, vários pets, cadastro de tutor e pet, coleta de endereço, consulta de preço e correção de horário durante a conversa.
- Horário indisponível, expediente, duração, capacidade, bloqueios, trabalho simultâneo e motorista ocupado.
- Reagendamento, cancelamento, reservas concorrentes, tentativa de alterar agenda de outro tutor e proteção de comandos administrativos.
- Pacote vencido, crédito comprometido, baixa única, saldo protegido, cancelamento sem débito e estorno único.
- Busca, coleta, chegada, atendimento, pet pronto, entrega, GPS, taxa validada, recebimentos parciais e desconto.
- Atendimento humano, pausa, resposta da equipe, reativação e estado de envio que bloqueia a troca durante transmissão.
- Eventos Meta antigos, assinatura alterada, deduplicação, IA indisponível, consentimento revogado e controle administrativo.

## Escopo da validação

O teste do PostgreSQL roda o SQL real com roles equivalentes às do Supabase. A autenticação e o Realtime hospedados dependem do projeto configurado e ficam na homologação. O teste de navegação usa navegador real em modo headless, dimensões de tela e emulação de rede. Instalação no sistema operacional de aparelhos físicos permanece pendente.

Chamadas, entrega e leitura na conta comercial da Meta, cobrança real, modelos aprovados, Docker em ambiente de produção e respostas ao vivo dos provedores não foram executados. O servidor local foi executado e serviu o PWA durante a suíte de navegador. O Vite emitiu avisos sobre comentários de uma dependência e tamanho do bundle.
