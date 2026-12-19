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
- Lotes com XX não são equiparados a códigos diferentes sem confirmação. Se o PariPassu não identifica todos os produtos, as faltas são provisórias e a interface destaca os avisos.
- Nenhuma planilha de operação é incluída neste repositório.

## Reaproveitamento
Núcleo e leitor PariPassu extraídos do Romaneio 2.0. Biblioteca SheetJS reutilizada do teste local anterior (Apache-2.0, direitos autorais preservados).
Testes: `node --test motor.test.mjs`.

## v1.0.1 — conferência parcial
Falhas de leitura por linha são apresentadas com arquivo, aba, linha Excel, SKU, lote, quantidade e motivo, também no Excel exportado. Registros válidos permanecem na conferência; SKU/lotes potencialmente afetados são provisórios e ficam fora dos indicadores confirmados. O botão ATUALIZAR AGORA recarrega a versão atual.
