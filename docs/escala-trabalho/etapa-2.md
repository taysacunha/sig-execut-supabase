# Etapa 2 — Estrutura, grupos e liderança

## Acesso
Férias → Estrutura → Grupos de Trabalho (`/ferias/estrutura?tab=grupos-trabalho`).

## Entregue
- Criação, consulta e edição de grupos-modelo com nome, observações e integrantes.
- Zero, um ou vários líderes, definidos entre os integrantes.
- Busca por nome de grupo, líder ou integrante; filtros por unidade, setor e situação; ordenação e paginação 25/50/100.
- Seleção de colaboradores ativos por nome (sem acentos), unidade e setor; inclusão individual ou de todos os filtrados sem duplicar ou perder líderes.
- Exibição de unidade/setor de origem; integrantes antigos inativos permanecem visíveis e podem ser removidos.
- Desativação e reativação confirmadas, sem exclusão de histórico.
- Gravação atômica via RPC, autorização de Férias e versão esperada contra sobrescrita concorrente; gravações diretas bloqueadas.
- Alterar integrantes ou liderança do modelo não altera os snapshots de sábados anteriores.
- Nenhuma ação de grupo lança horas automaticamente.

## Validação
- 19 testes Vitest (4 regras de seleção/modelo e 15 testes da API sem autenticação).
- Suíte SQL `db/tests/escala_trabalho_grupos.sql`: executada com papel autenticado, valida criação, dois líderes, duplicidades, rollback de edição inválida, colaboradores inativos, escrita direta bloqueada, snapshots históricos, concorrência, desativação/reativação e auditoria; todas as fixtures revertidas.
- Formulário isolado verificado via Playwright em 1280×1800 e 390×844: seleção, dois líderes, ausência de inativos, formulário preservado após erro simulado; sem erros de página.
- Fluxo completo autenticado na aplicação não verificado: Supabase externo não disponibiliza sessão de teste. A conferência isolada não substitui esse teste.

## Limites da etapa
Calendário de sábados, férias/afastamentos por data, substituições e transferências pertencem à Etapa 3; não estão disponíveis nesta entrega.

Estimativa registrada: 8,5h (faixa aprovada 8–9h).