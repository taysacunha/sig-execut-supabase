# Etapa 4 — Lançamentos manuais, presença, baixas e pagamentos

## Acesso
Férias → Escala de Trabalho. A página agora possui as abas **Calendário**, **Horas e baixas** e **Pagamentos**.

## Entregue
- Lançamento individual ou em lote para uma ou mais pessoas e/ou grupos. A formação atual do grupo é expandida sem duplicar quem também foi selecionado individualmente; cada pessoa recebe seu próprio registro com a mesma duração.
- Débitos em horas e minutos com os motivos aprovados: atestado médico, consulta médica, falta e outros. Créditos/horas extras usam hora extra, trabalho no sábado ou outros. Data, duração e justificativa são obrigatórias.
- Lista de origens com filtros por nome/unidade/setor/justificativa, tipo, situação e período, incluindo minutos lançados, disponíveis, baixas e estornos.
- Baixas parciais: 8h menos 2h deixam 6h; outra baixa de 2h deixa 4h. Débitos são compensados por trabalho no sábado/outros; créditos são usados por folga, saída antecipada/outros.
- Estorno justificado de origens e compensações, sem apagar ou reutilizar registros. Origem com baixa ativa não pode ser estornada antes das dependências.
- Conferência de presença por sábado, individualmente ou em lote. O usuário informa quem trabalhou, a duração realizada ou a ausência. Ausência não cria débito automaticamente; a tela orienta o lançamento manual.
- Sugestão semiautomática calculada com o **saldo atual**, mantendo visível o snapshot histórico: quem deve 2h e trabalha 3h compensa 2h e recebe 1h de crédito/HE; quem deve 4h e trabalha 3h continua devendo 1h. Cada sugestão precisa estar marcada para gerar movimentos.
- Confirmação atômica: qualquer inconsistência rejeita o lote inteiro. A chave de operação impede duplicidade em repetição/clique duplo e a versão da alocação previne gravação sobre edição concorrente.
- Presença confirmada pode ser desfeita com justificativa. As compensações e os créditos vinculados são estornados antes de a presença voltar a pendente; uso posterior do crédito bloqueia o desfazimento até a dependência ser estornada.
- Preparação de pagamento de HE com valor/hora digitado, horas/minutos, competência, data da quitação e justificativa. Exemplo validado: 5h × R$ 80 = R$ 400. Pagamento pendente reserva os minutos contra qualquer outro consumo.
- Lista de quitações com filtros, horas e valor filtrados. Ações para informar pagamento, editar a data, desfazer a marcação de pago mantendo a reserva e estornar a quitação liberando as horas, sempre com justificativa.

## Novas proteções no banco
- `escala_trabalho_presenca_operacoes`: identificação idempotente, conteúdo e situação da conferência.
- `escala_trabalho_presenca_vinculos`: vínculos auditáveis entre presença, compensações e lotes de crédito.
- `escala_trabalho_confirmar_presenca` e `escala_trabalho_desfazer_presenca`: wrappers `SECURITY INVOKER` sobre implementações protegidas no esquema privado.
- As novas tabelas têm RLS, somente leitura autenticada autorizada por Férias e nenhum acesso de visitantes; gravações operacionais diretas continuam bloqueadas.
- A validação de alocações agora aceita somente as transições de presença permitidas, mantendo snapshots históricos imutáveis.

## Validação
- `db/tests/escala_trabalho_presenca.sql`: suíte rollback-only executada no banco real; testa os exemplos 2h/3h e 4h/3h, ausência sem débito automático, vínculos, idempotência, alteração concorrente, dependência posterior, desfazimento individual/em lote, restauração de saldos, gravação direta e usuário sem permissão. Nenhuma fixture permaneceu.
- **56 testes Vitest aprovados** no módulo: cálculos de minutos, expansão sem duplicidade, sugestões, 8h → 6h → 4h, estornos, motivos, 5h × R$ 80, totais, calendário, grupos e acesso anônimo às tabelas/RPCs.
- Playwright em 1280×1800 e 390×844, com respostas simuladas do servidor: presença e sugestões, ausência, desfazer presença, novo lançamento de 8h, baixa de 2h, retorno visual a 6h, estorno da baixa, preparação de HE, pagamento, correção de data, desfazer pago e estorno da quitação. Nenhum erro de console.
- O teste visual detectou e corrigiu o filtro inicial que escondia origens ativas. A sugestão foi revista para usar saldo atual em vez do snapshot.
- Não verificado com uma sessão real conectada: o Supabase externo não permite ao assistente criar sessão. As regras autenticadas foram exercitadas por SQL transacional e a interface por servidor simulado, separadamente.

## Limites da etapa
Extrato cronológico completo e correções guiadas ficam na Etapa 5; termos na 6; Gantt na 7; relatórios na 8. Escalar, transferir, remover ou confirmar ausência nunca lança horas automaticamente.

Estimativa registrada: **13h** (faixa aprovada 12–14h).
