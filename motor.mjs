import { conferirEstoques } from './conferencia-estoques.mjs';
import { extrairParipassu } from './leitor-paripassu.mjs';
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
function lerOrigem(linhas, modo){
 const isCD=modo==='cd';
 const campos=['ORIGEM','TIPO PRODUTO','LOTE',isCD?'QUANTIDADE (CXS)':'QUANTIDADE'];
 const nome=isCD?'f_disponivel':'f_direcionado_comercial';
 const {i,h,registros}=encontrar(linhas,campos,nome);
 const o=h.indexOf('ORIGEM'),p=h.indexOf('TIPO PRODUTO'),l=h.indexOf('LOTE'),q=h.indexOf(campos[3]),s=h.indexOf('SALDO (CXS)'),d=h.indexOf('QTD. DIRECIONADA (CXS)');
 const itens=[];
 for(const [idx,r] of registros.entries()){
  const origem=header(r[o]), produto=val(r[p]), lote=val(r[l]);
  if(!origem&&!produto&&!lote)continue; // fórmulas nas linhas vazias do modelo
  if(isCD&&origem!=='CD - SP')continue;
  const sku=skuProduto(produto),contexto=nome+' linha '+(i+idx+2);
  if(!origem||!sku||!lote)throw Error('Origem/SKU/lote inválido: '+contexto+'.');
  const saldo=n(r[q],contexto);
  let restante=null,direcionada=null;
  if(isCD){
   if(s>=0&&val(r[s])!=='')restante=n(r[s],contexto+' saldo');
   if(d>=0&&val(r[d])!=='')direcionada=n(r[d],contexto+' direcionada');
   if(restante!==null&&direcionada!==null&&saldo!==restante+direcionada)
    throw Error('Quantidade, direcionada e saldo não fecham: '+contexto+'.');
   if(restante!==null&&restante>saldo)throw Error('Saldo superior à quantidade: '+contexto+'.');
  }
  itens.push({sku,lote,saldo,origem,restante,direcionada});
 }
 return itens;
}
export const extrairDirecionado=linhas=>lerOrigem(linhas,'direcionado');
export const extrairCD=linhas=>lerOrigem(linhas,'cd');
export function extrairRomaneio(linhas){
 const {i,h,registros}=encontrar(linhas,['SKU','LOTE COMPLETO','CX'],'Romaneio');
 const s=h.indexOf('SKU'),l=h.indexOf('LOTE COMPLETO'),q=h.indexOf('CX');
 const itens=[];
 for(const [idx,r] of registros.entries()){
  const sku=val(r[s]),lote=val(r[l]);if(!sku&&!lote&&!val(r[q]))continue;
  if(!sku||!lote)throw Error('Romaneio: SKU/lote inválido na linha '+(i+idx+2)+'.');
  itens.push({sku,lote,saldo:n(r[q],'Romaneio, linha '+(i+idx+2))});
 }
 return itens;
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
