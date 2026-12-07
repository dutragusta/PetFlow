# Instalação e homologação

Use primeiro um projeto Supabase e um número de teste, com dados fictícios. A ativação de número comercial, credenciais de produção e alterações que possam afetar a operação exigem autorização do responsável pelo estabelecimento.

## Supabase

1. Crie um projeto e aplique `supabase/migrations/202612070001_petflow.sql` no SQL Editor ou via Supabase CLI.
2. No Auth, crie as contas dos profissionais. Configure as políticas do projeto para impedir cadastro público e aplique os requisitos de senha da equipe. Copie os UUIDs das contas.
3. No SQL Editor, crie o estabelecimento e associe os membros. Use o UUID retornado no frontend.

```sql
insert into public.petflow_organizations (name)
values ('NOME DO ESTABELECIMENTO')
returning id;

insert into public.petflow_members (organization_id, user_id, role)
values
  ('UUID-DO-ESTABELECIMENTO', 'UUID-DO-ADMINISTRADOR', 'admin'),
  ('UUID-DO-ESTABELECIMENTO', 'UUID-DO-OPERADOR', 'operational');
```

Copie `.env.example` para `.env`. Defina `VITE_PETFLOW_MODE=production`, `VITE_ORG_ID`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`. Mantenha a chave de serviço somente no backend. O primeiro acesso inicia um estabelecimento vazio. Cadastre os profissionais antes de habilitar serviços. O RLS protege a tabela pública de sinais. O Realtime assina somente esta tabela, com atualização HTTP periódica como contingência.

## Meta WhatsApp Cloud API

1. Crie o aplicativo com WhatsApp no painel Meta e use uma conta WABA e o número de teste para homologação. Escolha uma versão Graph ativa e configure `META_GRAPH_VERSION` com o formato `vNN.N`.
2. Configure `META_APP_SECRET`, `META_VERIFY_TOKEN` (segredo aleatório escolhido pela equipe) e o token de acesso `META_ACCESS_TOKEN` com as permissões exigidas para mensageria. Em homologação, vincule apenas destinatários de teste autorizados.
3. Exponha `https://SEU-DOMINIO/webhooks/meta` por HTTPS. Adicione o callback e o token de verificação. Assine o campo `messages` e inscreva o app na conta WhatsApp Business correspondente.
4. Vincule o identificador **Phone Number ID** da Meta à organização. Números sem este vínculo são desconsiderados.

```sql
update public.petflow_organizations
set meta_phone_id = 'IDENTIFICADOR_NUMERICO_META'
where id = 'UUID-DO-ESTABELECIMENTO';
```

5. Ative `META_ENABLE_SEND=true` no ambiente de teste e reinicie. Envie “Quanto custa banho?” do destinatário autorizado. Verifique mensagem recebida, resposta, status de entrega e atualização das agendas abertas nos dois dispositivos.
6. No WhatsApp Manager, prepare e submeta modelos aprovados por evento. Associe os modelos a `META_TEMPLATES_JSON`. O idioma e o número de parâmetros precisam corresponder à configuração aprovada. Teste cada variante com destinatário homologado.

```dotenv
META_TEMPLATES_JSON={"pronto":{"name":"pet_pronto","language":"pt_BR","textParameter":false},"lembrete_1":{"name":"lembrete_agenda","language":"pt_BR","textParameter":true}}
```

Chaves suportadas: `confirmacao`, `reagendamento`, `cancelado`, `lembrete_1`, `lembrete_2`, `pickup_2` a `pickup_5`, `delivery_2` e `delivery_3`, `pronto`, `finalizado`, `pagamento`, `pacote_ultimo`, `pacote_encerrado`, `pacote_vencimento` e `marketing`. Para mensagens com um campo de corpo validado pela Meta, `textParameter:true` fornece o texto da fila como parâmetro posicional. Use `false` para um modelo fixo com o conteúdo já aprovado. Confira o texto efetivamente enviado no telefone de teste, em especial em campanhas. Marketing depende de consentimento e revisão humana e usa um modelo mesmo quando há janela aberta.

O servidor envia texto livre dentro da janela de atendimento iniciada pelo cliente. Fora dela usa apenas o modelo configurado para o evento. Marcadores pendentes, enviados, entregues, lidos, falhos e incertos aparecem no histórico. O aceite da API evidencia envio aceito. A entrega depende do retorno posterior da Meta.

[Documentação oficial da Meta](https://developers.facebook.com/docs/whatsapp/)

## IA

| Provedor       | Variáveis                                      | Detalhe                                                 |
| -------------- | ---------------------------------------------- | ------------------------------------------------------- |
| Determinístico | `AI_PROVIDER=deterministic`                    | Motor local sem credencial                              |
| OpenAI         | `AI_PROVIDER=openai`, `AI_MODEL`, `AI_API_KEY` | Modelo habilitado com resposta JSON em Chat Completions |
| Google Gemini  | `AI_PROVIDER=gemini`, `AI_MODEL`, `AI_API_KEY` | Modelo compatível com `generateContent` e JSON          |
| Ollama         | `AI_PROVIDER=ollama`, `AI_MODEL`, `OLLAMA_URL` | Servidor com o modelo baixado e alcançável pelo backend |

O limite padrão é 100 chamadas por dia por organização. Use `AI_DAILY_CALLS` para ajustar. O provedor é opcional, os segredos são exclusivamente do backend e o uso é registrado em `petflow_ai_usage`. Revise as condições de dados de cada provedor antes de usar mensagens legítimas. O classificador recebe só uma mensagem recortada com mascaramento básico de telefone e e-mail. Use o modo determinístico quando o texto do cliente precisar ficar inteiramente no backend do estabelecimento.

## Deploy

Hospede em um serviço Node com HTTPS e processo persistente. O mesmo processo serve frontend e API e executa o worker. Defina as variáveis `VITE_*` antes de `npm run build` e as demais em runtime. Considere `TRUST_PROXY_HOPS` só se estiver atrás de proxy controlado e confirme a quantidade de saltos. O worker precisa permanecer ligado para receber eventos, enviar notificações e reprocessar a fila.

```bash
npm ci
npm run lint
npm test
npm run build
npm run server
```

O Dockerfile fornece a alternativa de container. Injete as variáveis sensíveis no ambiente do container. Passe as três variáveis públicas do Supabase e o modo produção como argumentos de build. A verificação de saúde responde em `/api/health`. Uma hospedagem estática serve a demonstração com `dist/`; a produção usa o processo Node.

## Checklist de produção

- [ ] Obter autorização para vincular o número comercial e para alterações externas que afetem a loja.
- [ ] Configurar ambiente de homologação e repetir a jornada completa com um número Meta de teste.
- [ ] Verificar os perfis e o isolamento com contas de duas organizações independentes no Supabase hospedado.
- [ ] Validar entrega, leitura, falha, troca para atendimento humano e fluxo após janela de 24 horas.
- [ ] Submeter e testar modelos aprovados. Confirmar opt-in promocional e processo de revogação.
- [ ] Configurar escala, bairros, taxas, preços e prazos do comércio antes de habilitar reservas.
- [ ] Confirmar cobrança, limites, rotação de credenciais, alertas, backups e restauração.
- [ ] Definir retenção, exportação e exclusão de dados pessoais e procedimentos LGPD com o responsável pelo negócio.
- [ ] Rodar a PWA no iPhone e Android usados pela equipe. Conferir botões e troca de turno.
- [ ] Verificar logs, revisar itens de resultado incerto antes de reenviar e acompanhar a operação assistida inicial.
