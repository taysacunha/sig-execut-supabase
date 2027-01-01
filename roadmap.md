# Roadmap

## Escala de Trabalho — execução por etapas
- [x] Etapa 1 (11–13h): estrutura, permissões, snapshots, lotes e integridade; duas suítes SQL com rollback e 14 testes de API aprovados; 12h estimadas registradas em /dev. Sem telas nesta etapa.
- [x] Etapa 2 (8–9h): grupos-modelo na Estrutura, integrantes/líderes, filtros, edição atômica e desativação/reativação; 19 testes e suíte SQL rollback aprovados; formulário isolado conferido em computador/celular; 8,5h estimadas em /dev.
- [ ] Conferir criar, salvar e reabrir grupos pela tela com usuário conectado — sessão de teste indisponível no Supabase externo; persistência autenticada validada pela suíte SQL.
- [x] Etapa 3 (16–18h): calendário de sábados Bessa/Tambaú, alocações, conflitos e transferências; 34 testes e suíte SQL rollback aprovados; 17h já registradas em /dev.
- [ ] Conferir a Etapa 3 com usuário conectado — sessão indisponível no Supabase externo; regras validadas no banco e acesso anônimo pela API.
- [x] Etapa 4 (12–14h): lançamentos manuais, presença com saldo atual, baixas, pagamentos e estornos; 56 testes, suíte SQL rollback e fluxos visuais simulados aprovados; 13h estimadas.
- [ ] Conferir a Etapa 4 com usuário conectado — sessão indisponível no Supabase externo; banco validado por SQL e interface por respostas simuladas, sem erros de console.
- [x] Etapa 5 (11–13h): extrato individual, linha do tempo auditada, saldos por evento e correções por substituição atômica; 65 testes, suíte SQL rollback e fluxos visuais em computador/celular aprovados; 12h estimadas.
- [ ] Conferir a Etapa 5 com usuário conectado — sessão indisponível no Supabase externo; banco validado por SQL e interface por respostas simuladas, sem erros de console.
- [x] Etapa 6 (9–10h): termos individuais/coletivos, campos dinâmicos, imagens, textos e assinaturas em PDF; 71 testes e emissões simuladas/renderizadas aprovadas; 9,5h estimadas.
- [ ] Conferir a Etapa 6 com usuário conectado — sessão indisponível no Supabase externo; interface validada com dados simulados e acesso anônimo validado na API real.
- [x] Etapa 7 (7–8h): Gantt mensal, filtros, snapshots/saldos recalculados e painel de férias, afastamentos, inatividade, vários sábados e lotação; 77 testes e fluxos visuais simulados aprovados; 7,5h estimadas.
- [ ] Conferir a Etapa 7 com usuário conectado — sessão indisponível no Supabase externo; interface validada com dados simulados e acesso anônimo validado na API real.
- [x] Etapa 8 (5–6h): relatórios de horas extras para o contador (sem valores) e interno (com valores), mensal/vários meses e resumo anual, PDF e planilha; 86 testes, PDFs renderizados e fluxos visuais simulados aprovados; 5,5h estimadas.
- [ ] Conferir a Etapa 8 com usuário conectado — sessão indisponível no Supabase externo; interface validada com dados simulados.
- [x] Etapa 9 (8–9h): 169 testes do projeto aprovados (88 do módulo), seis suítes transacionais com reversão e auditoria estrutural de permissões aprovadas; sete abas conferidas em computador/celular com dados simulados, sem alterações nem erros de console; registro /dev de 8,5h estimadas.
- [ ] Homologação autenticada da Escala de Trabalho por Rhanna/Germana — a sessão de teste foi recusada por se tratar de Supabase externo; conferir criar/reabrir grupo, alocar/transferir, confirmar/desfazer presença, baixar/pagar/estornar e emitir documentos reais. As pendências autenticadas das etapas acima continuam abertas.

- [x] Implementar PDF em grade dos dados preenchidos dos formulários anuais, respeitando filtros e datas cadastradas.
- [x] Validar relatório e paginação (3 testes, 6 páginas conferidas sem cortes/sobreposições); registrar entrega em /dev (2h estimadas).
- [ ] Conferir emissão pelo botão com usuário conectado — sessão do Supabase externo indisponível.

- [x] Corrigir identificadores dos registros protegidos de /dev e prevenir variações de caixa; banco com zero inválidos, 221 registros e 1.736,5h preservadas, três testes aprovados, sem lançamento de horas.
- [ ] Conferir emissão dos PDFs de /dev autenticado — sessão indisponível no Supabase externo; validação de dados não apresenta bloqueios.

- [x] Adicionar “Em temporada” aos imóveis, validar salvamento/histórico, alinhar filtros e registrar horas em /dev (0,5h estimada).

- [x] Implementar venda de 10 dias dividida em 5/5, relatórios, bloqueios e compatibilidade com folgas.
- [x] Validar regras e persistência da divisão (23 testes automatizados e 9 verificações SQL com rollback) e registrar no histórico.
- [ ] Conferir visualmente salvar/reabrir venda 5/5 e PDFs com usuário conectado — sessão de teste indisponível no Supabase externo.

- [x] Implementar matriz de contas bancárias (nenhuma seleção = nenhuma conta), autorização no banco e testes transacionais de permissões.
- [x] Corrigir status após alteração do vencimento, unificar dia Fortaleza e validar regressões (18 testes e edição autenticada transacional).
- [ ] Conferir visualmente matriz e salvamento no navegador — sessão autenticada indisponível no Supabase externo.

- [x] Adicionar Homepage em /dev e corrigir preferências de notificações e ações de centros de custo; testes e registro histórico concluídos.
- [ ] Conferir Homepage, preferências e ações de centros visualmente com usuário conectado — sessão de teste indisponível no Supabase externo.

- [x] Implementar Veículos sem valores, geração por ciclo, baixas, exclusão justificada, ficha e filtros.
- [x] Validar testes de parcelas e datas, compilação e registrar os ajustes de Veículos no histórico.
- [ ] Validar visualmente geração, baixa e calendário mensal/anual com usuário autenticado — sessão de teste indisponível no Supabase externo.

- [x] Auditar a diferença real entre `dev_tracker` e `dev_tracker_log`.
- [x] Reconciliar o histórico sem perder horas do consolidado.
- [x] Usar `dev_tracker_log` como fonte única nas visões por sistema e cronológica.
- [x] Unificar totais e PDFs e validar a página `/dev`.
- [x] Diagnosticar as 58 atividades zeradas (teto artificial de 1.195h na importação).
- [ ] Executar `db/migrations/20260905120000_dev_tracker_log_fix_final.sql` no SQL Editor do Supabase (total esperado: 1.686h).
- [x] Remover da tela a comparação fixa com o acervo legado.
- [x] Bloquear lançamentos com horas zeradas ou negativas.
- [x] Alertar na tela sobre atividades zeradas e títulos duplicados.
- [x] Marcar como inválidos os scripts antigos de importação/reconciliação.
- [x] Documentar a regra de registro imediato de novas funcionalidades/correções no histórico.
- [x] Ampliar o diálogo de novo lançamento e corrigir textos completos e rolagem dos seletores.
- [x] Corrigir a folga lateral dos campos Tipo e Nº do documento no diálogo de lançamento.
- [x] Corrigir a primeira gravação da venda de dias e preservar os períodos de gozo em Férias.
- [x] Corrigir permissões relacionadas de Veículos/Bens, vínculo das recorrências e situação “Em aquisição” dos imóveis.
- [x] Verificar lançamentos antigos de recorrências de veículos sem vínculo e registrar esta correção em `/dev` (nenhum lançamento antigo exigia reparo).
- [x] Alinhar “nenhum centro marcado = todos” para Taysa, STI e demais usuários, preservando as permissões por aba.
- [x] Corrigir pendências cadastrais de imóveis, busca por código e classificação individual do RIP.
- [x] Permitir filtrar e justificar possíveis duplicidades no Calendário de Despesas.
- [x] Gerar e validar os encargos sem valor do Fiat 500 OFA 7777 no calendário anual.
- [x] Validar a entrega completa e registrá-la no histórico `/dev`.

- [x] Implementar retorno antecipado com confirmação e crédito atômico.
- [x] Implementar férias antecipadas internas, edição/estorno, central e saldo aquisitivo protegido.
- [x] Validar regras (38 testes, verificações SQL e diálogos em desktop/celular), registrar entrega em /dev (9h estimadas) e salvar alterações.

- [ ] Conferir os dois fluxos de férias com usuário conectado — Supabase externo não permite disponibilizar sessão de teste; diálogos isolados e verificações transacionais foram validados.

- [x] Atualizar Vitest para 4.1.12 e as dependências associadas; nova verificação sem vulnerabilidades conhecidas nas dependências de produção, 169 testes aprovados, compilação e tela de entrada conferidas; 0,5h registrada em /dev.

## Reformulação — Horas e baixas
- [x] Agrupar por colaborador com totais e detalhamento por origem/data.
- [x] Unificar baixas e pagamento; distribuir consumo por origem e garantir estorno completo.
- [x] Disponibilizar exclusão definitiva restrita ao superadmin, com confirmação e limpeza segura das dependências.
- [x] Validar testes (179 aprovados), duas suítes SQL com rollback, telas com dados simulados e registro /dev (9h).
- [ ] Homologar as novas ações com Rhanna/Germana autenticadas — sessão externa indisponível; não foram apagados registros reais de Camilly.

## Gerador de férias — regras de início, venda e aviso de pendências
- [x] Aviso ao salvar a prévia com colaboradores que ficarão pendentes ou serão salvos como exceção.
- [x] Gerador respeitando segunda-feira, sábado/domingo e véspera de feriado; sugestões e 2º período também.
- [x] Período da venda indicado no formulário anual (1º, 2º ou 5 + 5) e ajustável na prévia.
- [x] Férias de 2027 fora da regra: movidas as 29 datas que cabem em segunda-feira permitida (sem conflito de setor).
- [ ] 22 períodos de 2027 continuam fora da regra (5 em sábado/domingo) — Rhanna decide um a um no cadastro. Lista em Arquivos (ferias-2027-ajuste-para-segunda-feira.csv).
- [x] 196 testes aprovados, conferência visual com dados simulados e registro em /dev (6h estimadas).
- [ ] Carnaval e Sexta-feira Santa de 2027 não estão cadastrados em Feriados (não recorrentes) — a regra de véspera só enxerga feriados cadastrados.
- [ ] Rhanna gerar novamente a prévia de 2027 para as 5 pendentes e cadastrar o formulário da Clarissa.

## Revisão — presença, tarifas de HE e apresentação
- [x] Confirmar presença por horários reais manhã/tarde, compensar débitos e gerar sobra automaticamente, com reversão integral.
- [x] Tarifa por cargo, preenchimento em todos os caminhos e histórico de pagamento preservado; permitir tarifa excepcional justificada só na operação, mesmo com padrão cadastrado.
- [x] Previsão mensal e saldos nos relatórios, separados de pagamentos pendentes/pagos.
- [x] Duas colunas de créditos/débitos, colaboradores delimitados e baixa compacta.
- [x] Corrigir falso bloqueio do lançamento recente /dev e adicionar Tipo ao PDF.
- [x] Validar regras, banco e telas; registrar entrega da Escala em /dev.

- [ ] Cadastrar tarifas reais enviadas pelo contador em Estrutura > Cargos — aguarda a tabela de valores de Germana.
- [ ] Homologar presença manhã/tarde, baixa, exceção de tarifa e relatórios com Rhanna/Germana autenticadas — sessão do Supabase externo indisponível; verificações SQL e telas simuladas aprovadas.

## Lançamentos pelo ponto
- [x] Novo lançamento, correção, baixa (folga, saída antecipada, trabalho) e minutas calculados por horário previsto × ponto, sem quantidade digitada.
- [x] 218 testes aprovados, telas conferidas com dados simulados e registro em /dev (3h estimadas).
- [ ] Conferir a tela de correção de lançamento e o uso real com Rhanna autenticada — sessão externa indisponível para meus testes.

## Lançamento só com entrada e saída
- [x] Retirado o "horário previsto" do lançamento, da baixa e da correção; ficam manhã e/ou tarde com entrada e saída, e o tipo é escolhido. Combinado × realizado só no sábado.

## Editar lançamento de horas
- [x] Botão "Editar" em Horas e baixas e no Extrato: corrige data, horários, tipo, motivo e justificativa no próprio lançamento, sem estorno, com histórico do antes e depois.
- [x] 221 testes aprovados, verificação no banco com dados descartados e tela conferida com dados simulados; registro em /dev.
- [ ] Conferir a edição com Rhanna autenticada — sessão externa indisponível para meus testes.

- [x] Escala de plantões: equilíbrio dos externos (menos plantões primeiro, limite de 2 nos passes normais, desempate rotativo e equilíbrio final com troca direta/em ponte); 230 testes e simulação sobre as 11 semanas salvas desde 05/10 aprovados.
- [ ] Gerar uma semana nova pela tela para conferir a distribuição — a geração precisa de usuário conectado, indisponível no Supabase externo.
- [ ] Vincular Luis Antônio a locais externos em Locais > Corretores, se ele deve receber plantão externo — decisão de cadastro da Taysa/gestão.

## PDF dos Grupos de Trabalho
- [x] Adicionar seleção de um, vários ou todos os grupos e PDF em preto e branco com líderes, unidade e setor.
- [x] Conferir seleção e downloads com dados simulados no computador/celular, três páginas de PDF renderizadas, 233 testes aprovados e 1,5h registrada em /dev.

## Férias: meses seguidos e conflito no cadastro manual
- [x] Gerador evita 2º período em mês seguido; se só restarem meses seguidos, manda para revisão com datas livres sugeridas e confirmação ao salvar.
- [x] Aviso no formulário anual quando os meses escolhidos são seguidos.
- [x] Cadastro/edição manual: conflito de setor mostra datas livres ou segue como exceção; meses seguidos pedem confirmação.
- [x] 244 testes aprovados e telas conferidas com dados simulados.
- [ ] Conferir com Rhanna autenticada no gerador e no cadastro — sessão externa indisponível para meus testes.

## Férias: período aquisitivo nas férias geradas
- [x] Gerador grava o período aquisitivo; 31 férias de 2027 preenchidas; tela carrega mesmo se a atualização de situação falhar; 252 testes aprovados.
- [ ] Rhanna escolher o período e tirar 1 dia do gozo nas férias de 2027 da Jayenne (1 dia antecipado), e escolher o período de Rostephania, Daise e Lidiane (saldo parcial) — decisão dela no cadastro.

## Quitar períodos parciais
- [x] Liberar botão e seleção dos períodos parciais; alertar no diálogo e sugerir saldo restante.
- [x] Validar regras e diálogo: 257 testes aprovados, tabela/diálogo em computador e celular com dados simulados, sem quitar dados reais; 1h registrada em /dev.

## Dashboard: saldo de férias
- [x] Dashboard usa diasGozoInterno, sem confundir venda com gozo; testes de saldo zero e saldo pendente e navegador com dados simulados aprovados (259 testes).
- [x] Correção registrada em /dev (1h), sem alteração de férias ou quitações.

## Segurança — nove apontamentos selecionados
- [x] Restringir repasses por centro, vínculos de Estoque, contas desativadas, email confirmado e promoção inicial.
- [x] Remover dados pessoais dos diagnósticos de escala e proteger os dois caminhos de recriação de convite.
- [x] Validar 270 testes, suíte SQL isolada com rollback e recusa de convite sem autenticação; registrar 3h em /dev e marcar os nove apontamentos como corrigidos.

## Horas — ponto ou quantidade direta
- [x] Escolha dos dois modos no lançamento e edição, diferença contra jornada de 8h sugerida e histórico da apuração.
- [x] Testes das regras e conferência visual dos dois modos e edição, sem alterar lançamentos reais.
- [x] Registrar entrega em /dev e salvar alterações.

- [ ] Conferir gravação com Rhanna autenticada — sessão externa indisponível; os dois modos e a edição foram conferidos no navegador com respostas simuladas.

## Ajustes do diálogo de lançamento
- [x] Liberar Tipo nos dois modos, sem permitir gravar débito como crédito quando o ponto divergir.
- [x] Alternância visível em um clique e seleção ampla com todos os colaboradores escolhidos.
- [x] Testar lançamento/edição no navegador e registrar em /dev.

## Pendências visíveis, zero inicial e seleção em lote
- [x] Inicializar Horas com 0 visível mantendo validação explícita se ficar vazio.
- [x] Mostrar painel aparente de campos pendentes para confirmar e botões Selecionar/Desmarcar todos em colaboradores e grupos.
- [x] Validar testes (284 aprovados), build e tela no navegador em computador/celular com dados simulados e registrar em /dev (1h).

## Saldos e PDF do saldo de horas
- [x] Trocar o saldo líquido por "a ser compensado pelo colaborador" e "a ser pago pela empresa" em Horas e baixas.
- [x] Botão Gerar PDF com seleção de colaboradores, modelos resumido (em aberto, com Quitado / Sem pendências) e detalhado (lançamentos com status).
- [x] 294 testes aprovados, tela e PDFs conferidos no navegador com dados simulados; 2,5h em /dev.
- [ ] Conferir o PDF com os lançamentos reais na conta da Rhanna — sessão externa indisponível para meus testes.

## Períodos programados e quitação de débitos por dia
- [x] Períodos Aquisitivos: separar dias Programados de Gozados e criar o status Programado (junto dos Pendentes, com selo, card e filtro); Status ao lado do nome.
- [x] Horas e baixas: botão "Quitar débitos do dia" com seleção de um, vários ou todos, alerta de horas diferentes e confirmação; só débitos.
- [x] Testes das regras e conferência no navegador (computador e celular) com dados simulados; registrar em /dev.
- [ ] Conferir a quitação em lote gravando de verdade na conta da Rhanna — sessão externa indisponível para meus testes.

## Motivo Compensação nos lançamentos de horas
- [x] Substituir Atestado médico por Compensação na lista compartilhada e nas validações de lançamento/edição, sem alterar afastamentos ou cálculos.
- [x] Validar lançamento/edição e recusa de atestado no banco com reversão dos dados, 304 testes aprovados e registro de 0,5h em /dev.

## 30 dias direto em Padrão e em Exceção, com venda
- [x] Permitir 30 dias direto em Padrão, venda de até 10 dias só no 1º período e gozo interno preservado em Exceção, mantendo as opções existentes.
- [x] Não descontar a venda duas vezes na tabela, no contador, no calendário e nas folgas.
- [x] 310 testes, teste do banco com dados revertidos e navegador com dados simulados aprovados.
- [ ] Taysa/Germana: regravar o Anderson como Padrão com 10 dias vendidos — o cadastro real não foi alterado e a sessão externa não está disponível para meus testes.

## Período aquisitivo e concessivo no cadastro de férias
- [ ] Exibir os dois períodos, bloquear vínculo antes do concessivo e corrigir a escolha do cadastro e gerador, preservando antecipações.
- [ ] Corrigir 13 vínculos documentais de 2026 e sete de 2027 em cascata; conferir desligados e não mudar datas, vendas ou situação dos colaboradores.
- [ ] Validar regras no navegador, testes e banco com reversão dos dados de teste; registrar em /dev.
- [ ] Decisão da Taysa para Camily, Franklin, Jaqueline, Diego e Jesus: antecipação ou revisão de datas — não alterar automaticamente.
