# Escala de Trabalho — Etapa 1

## Entrega

Base de dados e integridade concluídas. Estimativa da etapa: **12h**, dentro das 11–13h aprovadas. As telas ainda não foram implementadas; a próxima entrega é a gestão dos grupos-modelo e líderes (Etapa 2).

O módulo pertence ao sistema Férias e usa seus colaboradores, unidades, setores e permissões. Não altera a escala dos corretores nem mistura horas com créditos em dias de férias ou folgas.

## Estrutura

| Tabela | Finalidade |
| --- | --- |
| `escala_trabalho_grupos` | Grupos-modelo, nome, descrição e ativação |
| `escala_trabalho_grupo_membros` | Integrantes e líderes do modelo |
| `escala_trabalho_sabados` | Dia, Bessa/Tambaú, funcionamento e minutos previstos |
| `escala_trabalho_grupos_dia` | Cópia identificada de um grupo em um sábado |
| `escala_trabalho_alocacoes` | Colaborador na data, grupo, presença e snapshots históricos |
| `escala_trabalho_lotes` | Identificação da ação coletiva e estorno |
| `escala_trabalho_horas` | Origens manuais de débitos/créditos em minutos |
| `escala_trabalho_baixas` | Consumos parciais, compensações e itens financeiros |
| `escala_trabalho_quitacoes_he` | Competência, preparação de pagamento e situação financeira |
| `escala_trabalho_auditoria` | Dados anteriores/novos e autoria das alterações |

## Ações protegidas disponíveis para integrar às próximas telas

- Lançar horas individualmente ou para uma lista de colaboradores, com chave idempotente para impedir repetição da mesma operação.
- Compensar parte das horas e desfazer compensações.
- Estornar uma ou várias origens de horas, bloqueando o conjunto inteiro quando houver baixas ativas dependentes.
- Preparar horas extras para pagamento com valor/hora informado por item; marcar como pago, corrigir a data, desfazer a marcação ou estornar a quitação.
- Consultar saldos disponíveis e detalhados; alocar um colaborador individualmente com validação e captura do saldo histórico.

As ações expostas usam funções `SECURITY INVOKER` e implementações privilegiadas no esquema não exposto `escala_trabalho_privado`. Cada implementação valida `auth.uid()` e `can_view_system`/`can_edit_system` para `ferias`. Usuários não podem gravar diretamente nas tabelas operacionais. Grupos, integrantes e horários têm gravação autorizada por RLS; visitantes não têm acesso.

## Regras verificadas

- Uma pessoa e um grupo não podem ocupar duas unidades no mesmo sábado; alocação individual e por grupo compartilham a mesma trava de pessoa/data.
- Férias, férias antecipadas e afastamentos impedem a inclusão individual. Na Etapa 3, a seleção de grupos apresentará os impedimentos e permitirá excluir o integrante ou escolher um substituto antes da confirmação.
- Escalar não lança horas. Os campos de presença estão preparados, mas sua confirmação e sugestões serão integradas na Etapa 4.
- O saldo é contado em minutos inteiros: 8h menos 2h deixam 6h; outra baixa de 2h deixa 4h.
- Uma baixa não pode anteceder a origem nem consumir minutos já usados ou reservados.
- Débitos usam atestado médico, consulta médica, falta ou outros; a justificativa é obrigatória.
- Pagamentos usam somente créditos do mesmo colaborador, com valor/hora positivo: 5h × R$80 = R$400.
- Preparar pagamento reserva os minutos. Desfazer apenas a marcação de pago mantém a reserva; estornar a quitação libera as horas. Um registro estornado não é reativado.
- Correções de quantidade, valor ou origem são feitas por estorno e novo lançamento; as telas das Etapas 4/5 devem apresentar isso como correção guiada, sem apagar o histórico.
- Nome, unidade cadastral, setor, líder, duração prevista e saldos disponíveis/reservados são copiados na alocação. Mudanças posteriores não reescrevem o snapshot.
- `saldo_snapshot_minutos` representa o saldo **disponível** líquido; `saldo_total_snapshot_minutos` também inclui HE reservada ainda pendente. Usar o saldo total no mapa e mostrar a reserva separadamente para não esconder valores a pagar.
- Travas por colaborador e validações no banco serializam consumos simultâneos; a validação completa de concorrência entre clientes permanece na Etapa 9.

## Verificações

- `db/tests/escala_trabalho_etapa1.sql`: origens, lotes, baixas, estornos, pagamentos, snapshots, duplicidades e usuários com/sem edição, executado novamente após o reforço dos privilégios.
- `db/tests/escala_trabalho_indisponibilidade.sql`: férias oficiais/antecipadas, motivos aprovados, crédito reservado, pagamento e duplicidade grupo/individual.
- As duas suítes SQL usam transações com reversão integral e validação de que não restaram colaboradores de teste.
- `src/lib/escalaTrabalho.integration.test.ts`: **14 testes aprovados** pela API real para bloqueios de visitantes.
- Privilégios e RLS conferidos nas dez tabelas; zero linhas de horas, alocações e auditoria de teste persistidas.
- Sem novos alertas de segurança após retirar as funções privilegiadas da área exposta. Alertas anteriores do projeto não foram alterados.
- Compilação da prévia sem erros. Não houve validação de telas autenticadas: elas ainda serão construídas e a sessão do Supabase externo não está disponível para o assistente.

## Continuidade

Mantidas as nove etapas e a estimativa global de **87–100h**. Etapas 2–9 ainda não entregues: grupos/estrutura, calendário/transferências, presença e lançamentos em tela, extrato, termos, Gantt, relatórios e validação completa.

As ações coletivas de presença/compensação, vínculos entre confirmação e lançamentos dependentes, correções guiadas e controle de versão para edição simultânea serão integrados na Etapa 4 antes de disponibilizar esses fluxos ao usuário. PDFs e planilhas permanecem nas Etapas 6/8; não há nenhuma geração automática de horas.
