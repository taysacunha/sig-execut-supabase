# Reformulação de Horas e baixas

## Interface
- Um colaborador por linha; expansão mostra cada origem por data, motivo, quantidade original, restante e todas as baixas.
- Cabeçalho distingue créditos/débitos lançados, crédito disponível, dívida restante, HE pendente e HE paga. Saldo líquido disponível é informativo, sem abatimento automático.
- Totais e ação total respeitam os lançamentos incluídos nos filtros. A baixa individual limita o consumo daquela natureza à origem escolhida.
- Um diálogo para folga, saída antecipada, outros, trabalho em sábado, desconto manual em folha, abatimento bilateral ou preparação de HE.
- Conferência mostra a distribuição da mais antiga para a mais nova. Pagamento reserva as horas; informar/editar/desfazer pago e estornar quitação estão na própria lista e continuam disponíveis em Pagamentos/Extrato.

## Segurança de movimentos
- Banco repete seleção, datas e saldos sob trava por colaborador e valida a chave da operação para não duplicar reenvios.
- Abatimento consome a mesma duração dos créditos e débitos atomicamente. Saldo insuficiente rejeita tudo.
- Desfazer uma baixa em conjunto desfaz o grupo inteiro e devolve os minutos para cada origem, inclusive o outro lado do abatimento.
- Correção isolada de parte do grupo é bloqueada; desfazer e registrar novamente. Presença vinculada só é desfeita pela ação de presença, com rollback se houver dependências.
- Horas pendentes/pagas não podem ser usadas em outra baixa; estornar quitação libera as reservas.

## Exclusão de testes
- Disponível em Horas e baixas (na expansão) e Extrato individual; apenas superadmin ativo, verificado no banco.
- Exige justificativa e digitar EXCLUIR em AlertDialog. Apaga todos os registros do colaborador neste módulo, inclusive fora dos filtros, de modo irreversível.
- Remove dependências, presenças/alocações e pais vazios. Mantém colaboradores, grupos-modelo, sábados e registros dos demais integrantes, inclusive pais compartilhados e snapshots.
- Remove auditorias dos registros apagados e grava um resumo da exclusão, sem restaurar os dados de teste no extrato.
- Nenhum registro real foi apagado durante esta entrega.

## Validação
- 179 testes Vitest aprovados, incluindo origens de 3h em 05/12 + 2h em 11/12, saldo de 20h extras/16h devidas, parcial/estorno, reserva/pago e bloqueios anônimos.
- `db/tests/escala_trabalho_baixas_total.sql`: distribuição, idempotência, saldo insuficiente/atomicidade, seleção individual/período, abatimento bilateral, desconto manual, reserva, exclusão autorizada/negada, dependências e preservação dos demais colaboradores; fixtures revertidas.
- `db/tests/escala_trabalho_estorno_presenca.sql`: estorno isolado vinculado bloqueado, desfazimento completo da presença e restauração da dívida; fixtures revertidas.
- Playwright desktop e celular com componentes reais e respostas de rede simuladas: expansão, ação individual/total, abatimento, cálculo de 5h × R$80 = R$400, duas origens no pagamento, data de pagamento na lista, confirmação de exclusão sem gravar dados reais.
- Compilação da última mudança aprovada. Homologação autenticada com Rhanna/Germana permanece pendente.
- 9h estimadas registradas uma única vez em /dev. Os 133 avisos anteriores do banco não foram alterados nesta entrega.
