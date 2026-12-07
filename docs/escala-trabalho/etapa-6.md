# Etapa 6 — Termos de compensação em PDF

## Acesso
Férias → Escala de Trabalho → **Termos** (`/ferias/escala-trabalho?aba=termos`).

## Entregue
- Emissão de **minuta individual** para um colaborador e **minuta coletiva** para pessoas e/ou grupos.
- Seleção coletiva de todos os colaboradores ativos em um clique; grupos e pessoas são expandidos sem repetir nomes.
- Dados preenchidos pelo usuário: data de referência, turno, horário inicial/final, horas trabalhadas e horas a compensar por participante.
- Campos dinâmicos para nome(s), CPF, cargo, unidade, setor, datas, turno, horários, durações, empresa e local de assinatura.
- CPFs são consultados somente para os participantes e respeitam as políticas de acesso da tabela de dados sensíveis; dados ausentes aparecem como “Não informado”.
- Minuta individual com identificação e assinaturas do colaborador e da empregadora.
- Minuta coletiva com quadro paginado de nomes, CPFs, unidade/setor, horas a compensar e assinatura de cada participante, além da assinatura da empregadora.
- Cabeçalho, rodapé, numeração de páginas, data/hora de emissão e identificação explícita como minuta para conferência.
- Editor de textos individual/coletivo, alinhamento à esquerda, centro, direita ou justificado e botões para inserir campos automáticos.
- Upload de imagens de topo e rodapé (PNG, JPG ou WebP, até 4 MB), redimensionamento sem corte e alinhamento configurável.
- Personalização salva neste navegador; restauração do padrão exige confirmação e não afeta dados da escala.
- Validação de participantes, data, durações, horários e campos obrigatórios antes do download.

## Limites e proteção dos dados
A emissão não lança, compensa, paga ou altera horas, não confirma presença e não modifica a escala. O documento é uma minuta editável e deve ser conferido antes da assinatura. Não há persistência de termos emitidos nem trilha de assinatura nesta etapa.

## Validação
- **71 testes Vitest aprovados** no módulo, incluindo seis testes específicos dos termos e 26 testes de acesso anônimo à API real.
- Cobertura dos termos: expansão sem duplicidade, todos os campos dinâmicos, validações, CPF, nome do arquivo, imutabilidade da entrada, A4 individual e paginação coletiva com 40 participantes.
- PDFs de amostra renderizados e conferidos: individual em uma página e coletivo com 24 participantes em três páginas, sem cortes, sobreposição de rodapé ou perda de assinaturas.
- Playwright em computador e celular, com respostas simuladas: validação de formulário, upload e persistência local da imagem, download individual e coletivo e conteúdo dos arquivos baixados. Nenhum erro de console e nenhuma chamada de mutação de horas.
- Não verificado com uma sessão real conectada: o Supabase externo não permite ao assistente criar sessão. O teste de interface utilizou dados simulados; as regras de acesso continuam protegidas no banco.

Estimativa registrada: **9,5h** (faixa aprovada 9–10h). A próxima etapa é a 7: visão Gantt e painel de alertas.
