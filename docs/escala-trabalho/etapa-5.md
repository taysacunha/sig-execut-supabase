# Etapa 5 — Extrato individual e linha do tempo

## Acesso
Férias → Escala de Trabalho → **Extrato individual** (`/ferias/escala-trabalho?aba=extrato`).

## Entregue
- Seleção de qualquer colaborador, inclusive inativo para consulta do histórico, com unidade e setor do cadastro.
- Filtros por período, categoria (lançamentos, baixas, HE preparadas/pagas, estornos e presenças), texto da justificativa e ordem cronológica.
- Resumo de horas devidas, crédito disponível, HE pendente, valores pendentes/pagos e saldo líquido ao fim do histórico.
- Linha do tempo com lançamentos, consumos parciais, preparação e confirmação de pagamentos, presença/ausência e estornos.
- Cada evento mostra data de referência, data/hora do registro, duração, valor quando houver, justificativa e saldo devedor/disponível/reservado após a operação.
- Os filtros alteram somente os eventos exibidos: o saldo mostrado continua considerando toda a cadeia de movimentos.
- A auditoria preserva pagamento confirmado, correção da data, desfazer pago, estorno depois de pago e presença desfeita; a linha do tempo não fica limitada à situação atual.
- Ações no próprio evento: novo lançamento, dar baixa, preparar HE, corrigir, estornar, informar/editar/desfazer pagamento e desfazer presença.

## Correções protegidas
- `escala_trabalho_substituir_horas`: corrige data, natureza, duração, motivo e justificativa por estorno do original e criação atômica de um novo lançamento.
- `escala_trabalho_substituir_baixa`: corrige data, duração, motivo e justificativa por estorno da baixa original e nova compensação atômica.
- Ambas exigem permissão de edição de Férias, versão atualizada esperada e motivo da correção. O original permanece no histórico e não pode ser reutilizado.
- Origem com baixa ou pagamento ativo exige desfazer as dependências primeiro. Movimentos criados pela presença orientam desfazer a presença, evitando deixar vínculos inconsistentes.
- Correção de baixa acima do saldo falha por inteiro e restaura a operação; nenhum estorno parcial permanece.
- Correções não alteram snapshots de saldos gravados nos sábados anteriores.

## Validação
- `db/tests/escala_trabalho_extrato.sql`: suíte rollback-only executada no banco real; cobre substituição de origem e baixa, saldo, auditoria, dependências, presença, atomicidade, registro estornado e usuário sem permissão. Nenhuma fixture permaneceu.
- **65 testes Vitest aprovados** no módulo, incluindo 8 do extrato: 8h → 6h → 4h, estorno de baixa, 5h × R$ 80 = R$ 400, reserva/pagamento/estorno, filtros sem alterar a cadeia, pagamento desfeito, estorno após pagamento e presença desfeita; 26 testes de acesso anônimo pela API real.
- Playwright em 1280×1800 e 390×844, com respostas simuladas: seleção, resumo, eventos, filtros, origem bloqueada por duas dependências, correção de baixa de 2h para 1h, atualização do saldo e exibição do estorno. Nenhum erro de console.
- Não verificado com uma sessão real conectada: o Supabase externo não permite ao assistente criar sessão. As regras autenticadas foram exercitadas por SQL transacional e a interface por servidor simulado, separadamente.

## Limites da etapa
Termos ficam na Etapa 6; Gantt na 7; relatórios na 8. A linha do tempo não gera lançamentos automáticos e não altera os dados oficiais de Férias.

Estimativa registrada: **12h** (faixa aprovada 11–13h).
