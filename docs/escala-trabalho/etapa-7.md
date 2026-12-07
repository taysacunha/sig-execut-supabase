# Etapa 7 — Visão Gantt e painel de alertas

## Acesso
Férias → Escala de Trabalho → **Visão Gantt** (`/ferias/escala-trabalho?aba=gantt`).

## Entregue
- Mapa mensal por colaborador, com todos os sábados do mês e alocações de Bessa e Tambaú na mesma visão.
- Nome, unidade de lotação e setor preservados nos snapshots; cada célula mostra unidade da escala, grupo ou individual, liderança, duração e presença.
- Navegação por mês/ano e filtros por texto, unidade da escala, grupo e setor.
- Detalhamento ao passar o cursor ou tocar na alocação: data, unidade, grupo, horário, duração prevista/trabalhada e presença.
- Dois valores claramente separados no detalhe: **saldo salvo ao escalar**, com data/hora do snapshot, e **saldo acumulado até o sábado**, recalculado pela RPC permissionada sem reescrever o histórico.
- Cartões com participantes/alocações filtrados, saldos da alocação mais recente de cada pessoa, alertas e trabalho fora da lotação.
- Painel com férias, férias antecipadas, afastamentos, cadastro inativo, colaborador em vários sábados e alocação em unidade diferente da lotação.
- A conferência usa `escala_trabalho_conferir`; somente `impedimento` e `ativo` geram alertas de revisão. A mensagem de duplicidade da própria alocação não é interpretada como erro.
- Falhas na conferência podem ser tentadas novamente sem impedir a leitura dos snapshots já carregados.
- Consulta somente: a tela não lança horas, não confirma presença e não altera alocações.

## Validação
- **77 testes Vitest aprovados** no módulo, incluindo seis testes específicos do Gantt e 26 testes de acesso anônimo à API real.
- Cobertura nova: agrupamento mensal sem alterar snapshots, filtros combinados, vários sábados, impedimento sem falsa duplicidade, cadastro inativo, resumo de saldos e lotação diferente.
- Playwright em computador e celular, com respostas simuladas: mapa, alertas, fora da lotação, tooltip com os dois saldos, filtro por nome e unidade. Nenhum erro de console e nenhuma RPC de mutação.
- Não verificado com uma sessão real conectada: o Supabase externo não permite ao assistente criar sessão. A interface foi validada com dados simulados; as regras de acesso continuam protegidas no banco.

Estimativa registrada: **7,5h** (faixa aprovada 7–8h). A próxima etapa é a 8: relatórios de horas extras para o contador e uso interno, em PDF e planilha.
