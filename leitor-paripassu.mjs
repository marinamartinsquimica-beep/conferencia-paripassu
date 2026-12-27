// Exportação PariPassu: aba "1. Estoque". Quantidade = ovos, Qtd. Caixas não é saldo confiável.
const normalizar=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();

// Capacidade logística do SKU confirmada pela operadora no Estoque Embalado
// em 23/10/2026. A exportação PariPassu omite (240) na descrição deste SKU.
// Não usar Capacidade da Embalagem / Qtd. Caixas como divisor dos ovos.
const capacidadesConfirmadas=Object.freeze({'10775':240});

// Reconhece tanto o formato histórico "(120)" quanto a exportação
// "(CAIXA 120 UN.)". O número do estojo (ex.: ESTOJO 10) não
// corresponde à quantidade de ovos da caixa logística.
export function lerOvosPorCaixaProduto(produto){
 const titulo=normalizar(produto);
 const declarados=[
  ...titulo.matchAll(/\(\s*CAIXA\s*[:\-]?\s*(\d+)\s*(?:UN(?:\.|IDADES?)?|UND\.?|OVOS?)?\s*\)/g),
  ...titulo.matchAll(/\(\s*(\d+)\s*\)/g)
 ].map(m=>Number(m[1]));
 if(!declarados.length)return null;
 if(declarados.some(q=>!Number.isSafeInteger(q)||q<=0))return null;
 if(new Set(declarados).size>1)
  throw Error('Capacidades de caixa divergentes no produto: '+String(produto)+'. Confira o cadastro PariPassu.');
 return declarados[0];
}

// onFalha registra a linha problemática e mantém as demais importáveis.
export function extrairParipassu(linhas,{onFalha,onReferencia}={}){
 const cab=linhas.findIndex(l=>l.some(v=>normalizar(v)==='TIPO PRODUTO')&&l.some(v=>normalizar(v)==='QUANTIDADE')&&l.some(v=>normalizar(v)==='LOTE'));
 if(cab<0)throw Error('Cabeçalho PariPassu não encontrado: Tipo Produto, Lote e Quantidade.');
 const h=linhas[cab].map(normalizar),iProduto=h.indexOf('TIPO PRODUTO'),iLote=h.indexOf('LOTE'),iOvos=h.indexOf('QUANTIDADE'),iRastro=h.indexOf('CODIGO DE RASTREAMENTO'),iPostura=h.indexOf('POSTURA')>=0?h.indexOf('POSTURA'):h.indexOf('DATA DE POSTURA');
 const mapa=new Map(),rastros=new Map(),conflitos=[],naoIdentificados=[],candidatos=[];let industriais=0,estojosAvulsos=0,semSku=0,linhasValidas=0,fracionadas=0,duplicados=0;
 const falha=(registro,motivo)=>{if(!onFalha)throw Error(motivo);onFalha({...registro,motivo});};
 for(const [idx,linha] of linhas.slice(cab+1).entries()){
  if(linha.every(v=>String(v??'').trim()===''))continue;
  const produto=String(linha[iProduto]??'').trim(),lote=String(linha[iLote]??'').trim(),sku=produto.match(/^(\d+)\s*-/)?.[1]||'',bruto=linha[iOvos];
  if(typeof onReferencia==='function'&&/^L\d+\.\d+\.\d{2}\.\d{2}\.\d{2,4}$/.test(normalizar(lote)))onReferencia({lote});
  if(/INDUSTRI/i.test(normalizar(produto))){industriais++;continue;}
  const postura=iPostura<0?'':String(linha[iPostura]??'').trim(),rastro=iRastro<0?'':String(linha[iRastro]??'').trim();
  const registro={linha:cab+idx+2,sku,lote,produto,quantidade:bruto??'',unidade:'ovos',rastro};
  try{
   const declarada=lerOvosPorCaixaProduto(produto),confirmada=capacidadesConfirmadas[sku]||null;
   // Estojo avulso de 10 ovos, confirmado pela operação: não é caixa.
   // Se houver capacidade logística declarada/confirmada ou indicação de CAIXA,
   // mantém-se a regra de caixas, inclusive para o mesmo SKU.
   const titulo=normalizar(produto);
   if(sku&&!declarada&&!confirmada&&!/\bCAIXA\b/.test(titulo)&&/\bESTOJO\b.*\b10[\s.-]*UN(?:IDADES?|D)?\b/.test(titulo)){
    estojosAvulsos++;continue;
   }
   if(declarada&&confirmada&&declarada!==confirmada)throw Error('Capacidade de caixa divergente: descrição '+declarada+' ovos; cadastro confirmado '+confirmada+'.');
   const ovosPorCaixa=declarada||confirmada;
   if(!sku||!ovosPorCaixa){
    semSku++;const motivo=!sku?'SKU não identificado em Tipo Produto':'Capacidade logística (ovos por caixa) não identificada';
    if(naoIdentificados.length<5)naoIdentificados.push(produto+' ['+motivo+']');
    if(onFalha)onFalha({...registro,motivo});continue;
   }
   if(!lote)throw Error('Lote ausente.');
   const ovos=Number(String(bruto??'').trim().replace(',','.'));
   if(String(bruto??'').trim()===''||!Number.isSafeInteger(ovos)||ovos<0)throw Error('Quantidade de ovos inválida.');
   if(!Number.isSafeInteger(ovosPorCaixa)||ovosPorCaixa<=0)throw Error('Capacidade logística inválida.');
   const a={sku,lote,postura,ovos,ovosPorCaixa,registro,rastro};
   candidatos.push(a);
   /* Campo auxiliar preservado para diagnóstico; não agrupa a conferência. */
  }catch(e){falha(registro,e.message);}
 }
 // Em modo de conferência parcial, não presumir qual saldo é correto num
 // conflito: isolar os registros da mesma referência e informar cada linha.
 const ignorados=new Set();
 for(const [rastro,grupo] of rastros){
  if(grupo.length<2)continue;
  const assinatura=x=>JSON.stringify([x.sku,x.lote,x.ovos,x.ovosPorCaixa]);
  const conflitante=new Set(grupo.map(assinatura)).size>1;
  if(conflitante){
   conflitos.push({codigo:rastro,sku:grupo[0].sku,lote:grupo[0].lote,anterior:grupo[0].ovos,atual:grupo[1].ovos});
   if(onFalha){for(const x of grupo){ignorados.add(x);onFalha({...x.registro,motivo:'Código de rastreamento em conflito: '+rastro+'. Linhas '+grupo.map(g=>g.registro.linha).join(', ')+'.'});}continue;}
  }
  const vistos=new Set();for(const x of grupo){const k=assinatura(x);if(vistos.has(k)){ignorados.add(x);duplicados++;}else vistos.add(k);}
 }
 for(const a of candidatos){
  if(ignorados.has(a))continue;
  const {sku,lote,postura,ovos,ovosPorCaixa,registro}=a;
  try{
   // Lotes mascarados podem pertencer a aviários diferentes: manter cada linha separada.
   const mascara=lote.toUpperCase().split('.').some(p=>/^X+$/.test(p));
   const chave=JSON.stringify([sku,lote.toUpperCase(),postura.toUpperCase(),mascara?registro.linha:null]),anterior=mapa.get(chave);
   if(anterior){
    if(anterior.ovosPorCaixa!==ovosPorCaixa)throw Error('Embalagens incompatíveis para SKU e lote.');
    if(!Number.isSafeInteger(anterior.ovos+ovos))throw Error('Volume de ovos excede o limite seguro.');
    anterior.ovos+=ovos;
   }else mapa.set(chave,{sku,lote,postura,ovos,ovosPorCaixa,linha:registro.linha});
   linhasValidas++;
  }catch(e){falha(registro,e.message);}
 }
 if(!mapa.size&&!onFalha)throw Error('Nenhum produto embalado reconhecido no PariPassu. '+semSku+' produtos sem SKU ou ovos/caixa identificados. '+naoIdentificados.join(' | '));
 const itens=[...mapa.values()].map(x=>{
  if(x.ovos%x.ovosPorCaixa!==0)fracionadas++;
  return {sku:x.sku,lote:x.lote,postura:x.postura,saldo:x.ovos/x.ovosPorCaixa,ovos:x.ovos,ovosPorCaixa:x.ovosPorCaixa,linha:x.linha};
 });
 return {itens,produtosNaoIdentificados:semSku,divergenciasIdentificacao:naoIdentificados,industriaisIgnorados:industriais,estojosAvulsosIgnorados:estojosAvulsos,linhasValidas,caixasFracionadas:fracionadas,duplicadosIgnorados:duplicados,conflitosRastreabilidade:conflitos};
}
