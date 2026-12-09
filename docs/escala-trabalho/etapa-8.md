# Etapa 8 — Relatórios de horas extras (contador e interno)

## Acesso
Férias → Escala de Trabalho → **Relatórios** (`/ferias/escala-trabalho?aba=relatorios`).

## Entregue
- **Relatório para o contador**: nome, CPF, dias trabalhados, horas de cada dia e total de horas extras do mês. Nenhum valor aparece na tela, no PDF ou na planilha.
- **Relatório interno**: além disso, valor da hora de cada dia, total de cada dia, total por colaborador, total do mês, total geral do período e separação entre pendente e pago (com a data do pagamento).
- **Detalhado por mês**, para um mês ou vários meses seguidos, e **Resumo anual**, com os doze meses por colaborador e o total do ano.
- Filtros: situação (a pagar, pagas ou ambas), unidade de lotação, colaboradores e grupos. Pessoas e grupos se somam sem repetir nomes; sem seleção, entram todos.
- Saída em **PDF** e **planilha**; a planilha traz as horas também em decimal e, no anual, abas próprias de horas e de valores.
- Prévia na tela igual ao que será emitido, com cartões de colaboradores, horas e (no interno) total a pagar.

## Regras
- A fonte são os pagamentos de HE preparados em Horas e baixas: horas × valor/hora informado (5h × R$ 80 = R$ 400). Nada é recalculado.
- O mês é o de **competência** do pagamento; o dia mostrado é o **dia trabalhado** que gerou o crédito.
- Pagamentos e itens estornados nunca entram.
- CPF aparece quando está no cadastro e o acesso do usuário permite; caso contrário, “Não informado”.
- Emitir relatório é somente consulta: não paga, não estorna e não altera horas.

## Validação
- **86 testes Vitest aprovados** no módulo, nove específicos dos relatórios: 5h × R$ 80, total geral com mais de um colaborador, estornos ignorados, filtros, ausência de valores na versão do contador (tabela e planilha), soma por dia, resumo anual, PDFs, planilhas e relatório vazio.
- PDFs de amostra (34 colaboradores, vários meses) renderizados e conferidos: mensal interno e do contador, anual interno e do contador, sem cortes ou sobreposições.
- Playwright em computador e celular, com respostas simuladas: prévia do contador sem valores, interno com R$ 400 / R$ 490, filtro de pagas, resumo anual, downloads de PDF e planilha, bloqueio quando não há dados. Nenhuma chamada de alteração.
- Não verificado com uma sessão real conectada: o Supabase externo não permite ao assistente criar sessão.

Estimativa registrada: **5,5h** (faixa aprovada 5–6h). A próxima etapa é a 9: validação completa, auditoria e registro.
