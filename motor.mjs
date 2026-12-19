import { conferirEstoques } from './conferencia-estoques.mjs';
import { extrairParipassu } from './leitor-paripassu.mjs?v=1.0.3';
export { extrairParipassu };
export const norm = v => String(v ?? '').trim().toUpperCase();
const header = v => norm(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ');
const key = x => JSON.stringify([norm(x.sku), norm(x.lote)]);
const val = v => String(v ?? '').trim();
const n = (v, contexto) => {
 const s=val(v), num=typeof v==='number'?v:Number(s.includes(',')?s.replace(/\./g,'').replace(',','.'):s);
 if(!s||!Number.isSafeInteger(num)||num<0) throw Error('Quantidade de caixas inválida: '+contexto+' ('+s+').');
 return num;
};
const skuProduto = p => val(p).match(/^(\d+)\s*-/)?.[1] || '';
function encontrar(linhas, campos, nome){
 const i=linhas.findIndex(r=>campos.every(f=>r.some(c=>header(c)===f)));
 if(i<0)throw Error(nome+': cabeçalho obrigatório não encontrado ('+campos.join(', ')+').');
 return {i,h:linhas[i].map(header),registros:linhas.slice(i+1)};
}
function lerOrigem(linhas, modo,{onFalha}={}){
 const isCD=modo==='cd';
 const campos=['ORIGEM','TIPO PRODUTO','LOTE',isCD?'QUANTIDADE (CXS)':'QUANTIDADE'];
 const nome=isCD?'f_disponivel':'f_direcionado_comercial';
 const {i,h,registros}=encontrar(linhas,campos,nome);
 const o=h.indexOf('ORIGEM'),p=h.indexOf('TIPO PRODUTO'),l=h.indexOf('LOTE'),q=h.indexOf(campos[3]),s=h.indexOf('SALDO (CXS)'),d=h.indexOf('QTD. DIRECIONADA (CXS)');
 const itens=[];
 for(const [idx,r] of registros.entries()){
  const origem=header(r[o]), produto=val(r[p]), lote=val(r[l]);
  if(!origem&&!produto&&!lote)continue; // fórmulas nas linhas vazias do modelo
  if(isCD&&origem&&origem!=='CD - SP')continue;
  const sku=skuProduto(produto),contexto=nome+' linha '+(i+idx+2);
  const registro={linha:i+idx+2,sku,lote,produto,origem,quantidade:r[q]??'',unidade:'caixas'};
  try{
   if(!origem)throw Error('Origem ausente.');
   if(!sku)throw Error('SKU não identificado em Tipo Produto.');
   if(!lote)throw Error('Lote ausente.');
   const saldo=n(r[q],contexto);
   let restante=null,direcionada=null;
   if(isCD){
    if(s>=0&&val(r[s])!=='')restante=n(r[s],contexto+' saldo');
    if(d>=0&&val(r[d])!=='')direcionada=n(r[d],contexto+' direcionada');
    if(restante!==null&&direcionada!==null&&saldo!==restante+direcionada)
     throw Error('Quantidade, direcionada e saldo não fecham: '+contexto+'.');
    if(restante!==null&&restante>saldo)throw Error('Saldo superior à quantidade: '+contexto+'.');
   }
   itens.push({sku,lote,saldo,origem,restante,direcionada,linha:registro.linha,produto});
  }catch(e){if(!onFalha)throw e;onFalha({...registro,motivo:e.message});}
 }
 return itens;
}
export const extrairDirecionado=(linhas,opts)=>lerOrigem(linhas,'direcionado',opts);
export const extrairCD=(linhas,opts)=>lerOrigem(linhas,'cd',opts);
export function extrairRomaneio(linhas,{onFalha}={}){
 const {i,h,registros}=encontrar(linhas,['SKU','LOTE COMPLETO','CX'],'Romaneio');
 const s=h.indexOf('SKU'),l=h.indexOf('LOTE COMPLETO'),q=h.indexOf('CX');
 const itens=[];
 for(const [idx,r] of registros.entries()){
  const sku=val(r[s]),lote=val(r[l]);if(!sku&&!lote&&!val(r[q]))continue;
  try{
   if(!sku)throw Error('SKU ausente.');
   if(!lote)throw Error('Lote completo ausente.');
   itens.push({sku,lote,saldo:n(r[q],'Romaneio, linha '+(i+idx+2)),linha:i+idx+2});
  }catch(e){if(!onFalha)throw e;onFalha({linha:i+idx+2,sku,lote,quantidade:r[q]??'',unidade:'caixas',motivo:e.message});}
 }
 return itens;
}
// Apenas o segmento XX é desconhecido. SKU e todos os demais segmentos
// permanecem obrigatoriamente iguais, sem inferir pela quantidade.
const partes=lote=>norm(lote).split('.');
const mascarado=lote=>partes(lote).includes('XX');
const coincide=(mascara,completo)=>{
 const a=partes(mascara),b=partes(completo);
 return !mascarado(completo)&&a.length===b.length&&b.every(Boolean)&&a.every((p,i)=>p==='XX'||p===b[i]);
};
export function reconciliarLotes({rom=[],dir=[],cd=[],pari=[],memoria=[]}){
 const indice=new Map(),falhas=[],recuperados=[];
 const registrar=(itens,fonte)=>{
  for(const x of itens){
   const sku=norm(x?.sku),lote=norm(x?.lote);
   if(!sku||mascarado(lote)||partes(lote).length<2||!partes(lote).every(Boolean))continue;
   if(!indice.has(sku))indice.set(sku,new Map());
   const lotes=indice.get(sku);
   if(!lotes.has(lote))lotes.set(lote,new Set());
   lotes.get(lote).add(fonte);
  }
 };
 registrar(Array.isArray(memoria)?memoria:[],'Memória local');
 registrar(rom,'Romaneio');registrar(pari,'Estoque PariPassu');
 const resolver=(itens,fonte)=>itens.flatMap(x=>{
  if(!mascarado(x.lote))return [x];
  const candidatos=[...(indice.get(norm(x.sku))||[])].filter(([lote])=>coincide(x.lote,lote));
  const registro={fonte,linha:x.linha,sku:x.sku,lote:x.lote,produto:x.produto,origem:x.origem,quantidade:x.saldo,unidade:'caixas'};
  if(candidatos.length!==1){
   falhas.push({...registro,motivo:candidatos.length?'Lote ambíguo: '+candidatos.map(([lote])=>lote).join(' / ')+'. Conferir lote original.':'Nenhum lote completo correspondente no Romaneio, PariPassu ou memória local.'});
   return [];
  }
  const [lote,referencias]=candidatos[0];
  recuperados.push({...registro,loteCompleto:lote,referencias:[...referencias].join(' + ')});
  return [{...x,lote}];
 });
 const novaMemoria=[...indice].flatMap(([sku,lotes])=>[...lotes.keys()].map(lote=>({sku,lote})));
 return {rom:resolver(rom,'Romaneio'),dir:resolver(dir,'Direcionado'),cd:resolver(cd,'Disponível CD'),pari:resolver(pari,'Estoque PariPassu'),falhas,recuperados,memoria:novaMemoria};
}
// Lote completo + SKU, sem equivalências presumidas. Direcionado CD e
// Disponível CD são o mesmo estoque, mas o Romaneio representa outro local.
export function comparar(romaneio,direcionado,cd,pari){
 const m=new Map();
 const get=x=>{const k=key(x); if(!val(x.sku)||!val(x.lote))throw Error('SKU/lote inválido.');
  if(!m.has(k))m.set(k,{sku:val(x.sku),lote:val(x.lote),romaneio:0,direcionado:0,direcionadoCD:0,cd:0});
  return m.get(k);};
 for(const x of romaneio)get(x).romaneio+=n(x.saldo,'Romaneio');
 for(const x of direcionado){const a=get(x),q=n(x.saldo,'Direcionado');a.direcionado+=q;if(header(x.origem)==='CD - SP')a.direcionadoCD+=q;}
 for(const x of cd)get(x).cd+=n(x.saldo,'CD');
 const linhas=[...m.values()].filter(a=>a.romaneio+a.direcionado+a.cd>0).map(a=>{
  const sobreposicao=Math.min(a.direcionadoCD,a.cd);
  // Só caixas direcionadas da origem CD - SP podem estar no disponível CD.
  // Quantidades maiores em uma das duas fontes permanecem contabilizadas.
  const esperado=a.romaneio+a.direcionado+a.cd-sobreposicao;
  return {...a,sobreposicao,esperado};
 });
 const resultado=conferirEstoques(linhas.map(a=>({...a,saldo:a.esperado})),pari);
 const mapa=new Map([...resultado.pendencias,...resultado.conformesItens].map(a=>[key(a),a]));
 return linhas.map(a=>{
  const b=mapa.get(key(a)),paripassu=b?.paripassu??0,falta=b?.diferenca??0;
  const origens=[a.romaneio>0?'Romaneio':'',a.direcionado>a.sobreposicao?'Direcionado exclusivo':'',a.cd>0?'CD':''].filter(Boolean);
  return {...a,paripassu,falta,origem:falta<=1e-9?'Conforme':origens.length===1?origens[0]:origens.join(' + ')+' — origem exata indeterminada',tipo:falta>1e-9?(paripassu===0?'Ausente / sem saldo':'Saldo insuficiente'):'Conforme'};
 }).sort((a,b)=>b.falta-a.falta||a.sku.localeCompare(b.sku,'pt-BR')||a.lote.localeCompare(b.lote,'pt-BR'));
}

// Se falta lote, todos os lotes daquele SKU precisam revisão; se falta o
// SKU, usa-se o lote conhecido. Sem ambos, não há como limitar o impacto.
export function classificarFalhas(resultados,falhas){
 const chaves=new Set(),skus=new Set(),lotes=new Set(),mascaras=[];let geral=false;
 for(const f of falhas){const sku=norm(f.sku),lote=norm(f.lote);
  if(lote&&mascarado(lote))mascaras.push({sku,lote});else if(sku&&lote)chaves.add(key(f));else if(sku)skus.add(sku);else if(lote)lotes.add(lote);else geral=true;
 }
 return resultados.map(r=>({...r,revisar:geral||chaves.has(key(r))||skus.has(norm(r.sku))||lotes.has(norm(r.lote))||mascaras.some(f=>(!f.sku||f.sku===norm(r.sku))&&coincide(f.lote,r.lote))}));
}
