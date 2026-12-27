# Conferência PariPassu

Sistema independente do Romaneio 2.0. Três uploads locais: Romaneio, Direcionamento e Estoque PariPassu. Não realiza baixas, não modifica as planilhas nem envia os dados ao GitHub.

## Regras
- Romaneio: aba Romaneio Total (ou única aba), colunas SKU, LOTE COMPLETO, CX.
- Direcionamento: aba f_direcionado_comercial, Origem, Tipo Produto, Quantidade e Lote; SKU extraído de Tipo Produto.
- Disponível CD: aba f_disponivel, **Origem = CD - SP**, Quantidade (Cxs), Tipo Produto e Lote.
- PariPassu: aba 1. Estoque, Quantidade em ovos dividida pela capacidade logística do SKU. Mantida a regra original de identificação, industriais e rastreabilidade.
- Consolidar por SKU + lote completo; a postura não é uma chave adicional.
- Sobreposição CD: menor quantidade entre o Direcionado de origem CD - SP e o Disponível CD para o mesmo SKU/lote.
- Esperado = Romaneio + Direcionado + Disponível CD - sobreposição CD.
- Falta = máximo entre zero e Esperado - PariPassu. PariPassu contabilizado uma única vez. Excedente é conforme.
- Lotes com X/XX: recuperação automática somente por referência completa única com os mesmos segmentos conhecidos, independentemente do SKU. Romaneio, PariPassu, Direcionado, Disponível CD, Disponível Fazenda (apenas referência, sem volume) fornecem evidências atuais. Os vínculos históricos de lote base e aviário oferecem sugestões, sem atribuição automática. Em caso de dúvida escolha um candidato ou digite o lote conferido; a confirmação recalcula a conferência e registra a substituição no Excel. A memória guarda exclusivamente lote base e aviário, nunca SKU, data de postura ou volumes. Lotes mascarados do PariPassu são mantidos por linha para evitar juntar aviários diferentes.
- Nenhuma planilha de operação é incluída neste repositório.

## Reaproveitamento
Núcleo e leitor PariPassu extraídos do Romaneio 2.0. Biblioteca SheetJS reutilizada do teste local anterior (Apache-2.0, direitos autorais preservados).
Testes: `node --test motor.test.mjs app.test.mjs`.

## v1.0.1 — conferência parcial
Falhas de leitura por linha são apresentadas com arquivo, aba, linha Excel, SKU, lote, quantidade e motivo, também no Excel exportado. Registros válidos permanecem na conferência; SKU/lotes potencialmente afetados são provisórios e ficam fora dos indicadores confirmados. O botão ATUALIZAR AGORA recarrega a versão atual.

## v1.0.2 — duas planilhas e recuperação do lote completo
É possível conferir Romaneio + PariPassu ou Direcionamento + PariPassu, sem tratar a fonte não enviada como falha. Se apenas Romaneio e Direcionamento forem enviados, o sistema consolida volumes, sem calcular faltas contra um PariPassu não enviado.

O aviso de atualização segue o Soma SKU: consulta version.json sem cache, aparece quando existir versão superior e recarrega com a versão nova após confirmação se houver arquivos selecionados.

## v1.0.3 — estojos avulsos
Registros PariPassu identificados como estojo de 10 unidades, sem indicação de caixa nem capacidade logística declarada/confirmada, são excluídos da conferência de caixas e contabilizados apenas em aviso informativo. Registros de caixas dos mesmos SKUs continuam sendo conferidos.

## v1.0.4 — recuperação de lotes e aviários
Candidatos com referências visíveis, confirmação por linha e memória ampliada; as regras de soma e sobreposição permanecem.

## v1.0.5 — cadastro local de lotes e aviários
A seção Memória local permite consultar todos os lotes aprendidos, adicionar um lote completo ou um vínculo de lote base/aviário. Apenas o navegador armazena esses dados. A memória anterior é preservada; novos cadastros são sugestões que exigem confirmação. Se o armazenamento do site for apagado, as próximas importações reconstroem a memória com as referências presentes nas planilhas. Não há envio de dados nem backup no GitHub.

## v1.0.6 — memória independente do SKU
A memória e a recuperação utilizam exclusivamente o lote completo, sem associação ao SKU. Os registros anteriores são migrados e deduplicados por lote, sem descartar referências válidas. Se mais de um lote completo corresponde à máscara, exige confirmação mesmo quando os SKUs são diferentes. A conferência das quantidades continua separada por SKU + lote para não misturar produtos distintos.

## v1.0.7 — memória de lote base e aviário
Migração local dos registros antigos e dos aviários cadastrados: deduplica por par, preserva zeros à esquerda e múltiplos aviários por base. O cadastro e a lista não exigem lote completo. O lote completo é reconstruído com a postura da entrada atual; somente referência completa única da planilha atual permite recuperação automática. A memória fornece sugestões para confirmação por linha. A chave antiga é removida apenas após gravação verificada da nova lista. A conferência e o Excel continuam por SKU + lote completo.


## v1.0.8 — mudança supervisionada
A regra de agregação de `comparar` nesta versão passa a calcular `sobreposicao` como `Math.min(a.direcionado,a.cd+a.romaneio)`, substituindo a sobreposição anterior nessa função. A identidade e demais comportamentos são preservados.


## v1.0.9 — alteração expressa de regra
O campo CODIGO DE RASTREAMENTO deixa de agrupar ou excluir registros da conferência; demais validações e identidade principal são preservadas. A expectativa anterior de associação pelo campo auxiliar foi substituída, conforme pedido explícito. Esta regra atual prevalece sobre referências anteriores ao agrupamento por esse campo.


## v1.0.10 — recuperação por evidência verificada
Uma sugestão única proveniente de vínculo já cadastrado pode preencher automaticamente a máscara com os segmentos atuais preservados quando não há referência exata. Múltiplos candidatos ou memória vazia continuam bloqueados para confirmação. A regra anterior que exigia confirmar mesmo um único vínculo já cadastrado foi substituída. Os demais critérios de quantidade, identificação e agrupamento permanecem.
A coleta de referências completas também identifica vínculos nos registros excluídos do cálculo, sem somar seus volumes. Vínculos ainda ausentes são apresentados para cadastro local, sem inventar valores.
A fonte explicitamente indicada (Estoque PariPassu) também comprova vínculos únicos mesmo com sufixo diferente; os segmentos variáveis da entrada permanecem inalterados. A chave de comparação e o cálculo não mudam.
