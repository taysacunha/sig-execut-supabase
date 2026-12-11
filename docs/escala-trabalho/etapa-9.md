# Etapa 9 — Validação final, auditoria e registro

## Resultado
As verificações automatizadas da Escala de Trabalho foram concluídas sem alteração das regras de negócio ou dos registros operacionais. A homologação com uma sessão real continua pendente.

## Verificações executadas
- **169 testes aprovados em 23 arquivos** na suíte completa do projeto, incluindo **88 testes da Escala de Trabalho**. Desses, 28 exercitam a API real sem autenticação.
- As seis suítes `db/tests/escala_trabalho_{etapa1,indisponibilidade,grupos,calendario,presenca,extrato}.sql` foram executadas novamente pela ferramenta de migrations, com reversão dos cadastros, lançamentos, alterações temporárias de permissão e auditorias.
- Consulta final: zero colaboradores, sábados, horas ou auditorias de teste remanescentes.
- Nova suíte `db/tests/escala_trabalho_auditoria.sql`, aprovada: as 12 tabelas têm RLS e políticas; visitantes não têm leitura nem escrita; usuários autenticados não podem excluir diretamente ou gravar nas tabelas operacionais. A exceção intencional é cadastrar/editar o horário do sábado, protegido por políticas e triggers.
- As rotinas públicas operacionais são security-invoker; rotinas internas de trigger não têm execução para usuários autenticados; nenhuma rotina do módulo admite execução anônima e o esquema privado não admite uso por visitantes.
- Novos testes permanentes de acesso para estorno de origens/baixas e pagamento, edição e desfazimento de quitações.
- Compilação da última alteração aprovada e `git diff --check` sem problemas.

## Conferência no navegador
Python Playwright com Chromium no servidor local, 1280×1800 e celular 390×844:
- A página real `/ferias/escala-trabalho` sem sessão redireciona para o login.
- Página isolada usando o módulo real e respostas de rede simuladas vazias: Calendário, Bessa/Tambaú, Horas e baixas, Extrato individual, Pagamentos, Termos, Visão Gantt e Relatórios.
- Navegação entre abas e unidades; indicação de acesso somente para consulta; relatório vazio bloqueia PDF e planilha.
- Nenhuma chamada de alteração enviada e nenhum erro de console ou de execução no teste final.
- Capturas de computador e celular conferidas. Este teste não comprova persistência autenticada nem geração de documentos com dados reais; os geradores foram exercitados pelos testes automatizados.

## Regras críticas revalidadas
- Lançamento manual, deduplicação de colaboradores e operação em lote atômica.
- Débito de 8h com duas baixas de 2h deixa 4h, sem reutilizar minutos consumidos.
- Grupo e indivíduo não podem duplicar alocação no mesmo sábado entre unidades; transferência é explícita.
- Férias, férias antecipadas, afastamentos e inatividade são impedimentos; grupo exige decisão sobre exclusão/substituição.
- Escalar não lança horas. Presença com aplicação explícita da sugestão: dívida de 2h e trabalho de 3h gera 1h de crédito; dívida de 4h deixa 1h devida. Ausência não gera débito automático.
- HE de 5h a R$80 totaliza R$400; preparação reserva as horas, desfazer pago mantém a reserva e estornar a quitação libera as horas.
- Dependências devem ser desfeitas antes da origem; correções por substituição preservam histórico e auditoria; snapshots antigos não são reescritos por edição de grupo ou saldo.
- Relatórios do contador não recebem colunas monetárias; relatórios internos consolidam valores e ignoram estornos.

## Homologação pendente
A tentativa de obter sessão foi recusada porque o Supabase é gerenciado externamente. Não foram solicitadas credenciais nem criada uma conta de teste.

Rhanna/Germana devem conferir com seu acesso normal:
1. Criar, editar e reabrir um grupo; confirmar integrantes e líderes.
2. Definir horário, alocar grupo/indivíduo, tentar duplicidade e transferir entre unidades/sábados.
3. Confirmar presença com e sem aplicação da sugestão; desfazer e testar bloqueio por dependência.
4. Lançar horas, dar baixas parciais, corrigir e estornar, conferindo o extrato.
5. Preparar HE, informar pagamento, editar data, desfazer pago e estornar a quitação.
6. Emitir termos e relatórios reais do contador/internos, mensal e anual, com CPF conforme a permissão.

## Escopo e horas
Estimativa registrada da Etapa 9: **8,5h**, dentro da faixa aprovada de 8–9h. Os registros das oito etapas anteriores foram conferidos; não foram duplicados.

Os 169 avisos preexistentes do verificador de banco não foram corrigidos nesta etapa. Incluem avisos de rotinas privilegiadas, uma visão privilegiada, uma tabela com RLS sem políticas e proteção contra senhas vazadas desativada. A auditoria desta etapa é específica do módulo e não certifica a segurança de todo o projeto.