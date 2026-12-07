# Etapa 3 — Calendário de sábados, alocações e validações

## Acesso
Férias → Escala de Trabalho (`/ferias/escala-trabalho?ano=AAAA&mes=M&unidade=bessa|tambau`).

## Entregue
- Mês e ano selecionáveis, abas Bessa e Tambaú e um cartão por sábado do mês.
- Horário de funcionamento por sábado e unidade, informado pelo usuário (sem padrão inventado), com opção de aplicar aos demais sábados do mês. É obrigatório antes de escalar.
- Adicionar grupo: vem com a formação do modelo de Estrutura; a conferência mostra integrantes em férias, férias antecipadas, afastados, inativos ou já escalados no dia. O usuário mantém o grupo sem eles, desmarca outros integrantes e/ou inclui substitutos. Alterações valem só para aquele sábado.
- Adicionar colaborador individual (um ou vários) e incluir pessoa em um grupo já escalado no sábado. Quem está impedido aparece bloqueado com o motivo.
- Bloqueios com mensagem: mesmo grupo ou mesma pessoa nas duas unidades no mesmo dia; pessoa já escalada na mesma unidade (por grupo ou individualmente); férias/afastamento; colaborador inativo.
- Transferir pessoa ou grupo para a outra unidade no mesmo dia (mantém o registro e o saldo gravado) ou para outro sábado deste mês ou do seguinte (encerra a escala antiga e grava nova, com o saldo do momento).
- Remover pessoa ou grupo com justificativa obrigatória; grupo sem integrantes é encerrado; nada é apagado do histórico.
- Cada linha mostra lotação (unidade • setor do cadastro), aviso de lotação em outra unidade, líder e o saldo gravado naquele sábado (deve / crédito / HE a pagar), sem compensar um pelo outro.
- Aviso com os colaboradores escalados em mais de um sábado do mês, considerando as duas unidades.
- Alterar o horário atualiza a duração prevista das escalas sem presença confirmada e é bloqueado quando há presença confirmada.
- Escalar, transferir ou remover não lança horas.

## Ações protegidas novas
`escala_trabalho_conferir`, `escala_trabalho_alocar_grupo`, `escala_trabalho_alocar_pessoas`, `escala_trabalho_cancelar_alocacoes`, `escala_trabalho_cancelar_grupo_dia`, `escala_trabalho_transferir_alocacoes`, `escala_trabalho_transferir_grupo_dia`. Todas validam a permissão de Férias, são atômicas (um impedimento rejeita a operação inteira e lista todos os motivos) e usam chave de operação contra clique repetido.

## Validação
- `db/tests/escala_trabalho_calendario.sql` (rollback-only): conferência, grupo com afastado, substituto, liderança do dia, duplicidade de grupo e de pessoa nas duas unidades e na mesma, lote individual rejeitado por inteiro, repetição da mesma operação, horário refletido, transferências no mesmo dia e para outro sábado, saldo histórico por sábado, remoções, auditoria, gravação direta bloqueada e usuário sem permissão. Fixtures conferidas como revertidas.
- Vitest: 13 testes das regras de exibição e 21 de acesso anônimo pela API real.
- Navegador (Playwright, 1280×1800 e 390×844) com **respostas simuladas do servidor**: horário, adicionar grupo com pessoa em férias e substituto, individual, aviso de vários sábados, transferência com erro do servidor, remoção e troca de aba.
- Não verificado: fluxo com usuário real conectado. O Supabase externo não permite sessão de teste; as regras do banco foram verificadas pela suíte SQL e a tela pelos dados simulados, separadamente.

## Limites da etapa
Confirmação de presença, sugestão de horas, lançamentos e baixas em tela ficam na Etapa 4; extrato na 5; termos na 6; Gantt na 7; relatórios na 8.

Estimativa registrada: 17h (faixa aprovada 16–18h).
