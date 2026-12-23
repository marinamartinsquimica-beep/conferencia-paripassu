import { conferirEstoques } from './conferencia-estoques.mjs';
import { extrairParipassu } from './leitor-paripassu.mjs?v=1.0.6';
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
function lerOrigem(linhas, modo,{onFalha,onReferencia}={}){
 const isCD=modo==='cd';
 const campos=['ORIGEM','TIPO PRODUTO','LOTE',isCD?'QUANTIDADE (CXS)':'QUANTIDADE'];
 const nome=isCD?'f_disponivel':'f_direcionado_comercial';
 const {i,h,registros}=encontrar(linhas,campos,nome);
 const o=h.indexOf('ORIGEM'),p=h.indexOf('TIPO PRODUTO'),l=h.indexOf('LOTE'),q=h.indexOf(campos[3]),s=h.indexOf('SALDO (CXS)'),d=h.indexOf('QTD. DIRECIONADA (CXS)');
 const itens=[];
 for(const [idx,r] of registros.entries()){
  const origem=header(r[o]), produto=val(r[p]), lote=val(r[l]);
  if(!origem&&!produto&&!lote)continue; // fórmulas nas linhas vazias do modelo
  if(isCD&&origem&&origem!=='CD - SP'){
   // Fazenda fornece referência de lote, jamais saldo CD.
   if(origem==='FAZENDA'&&skuProduto(produto)&&lote)onReferencia?.({sku:skuProduto(produto),lote});
   continue;
  }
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
// O segmento mascarado é desconhecido; os demais devem coincidir.
const partes=lote=>norm(lote).split('.');
const desconhecido=p=>/^X+$/i.test(p);
const mascarado=lote=>partes(lote).some(desconhecido);
const completo=lote=>!mascarado(lote)&&partes(lote).length>=2&&partes(lote).every(Boolean);
export const coincide=(mascara,lote)=>{
 const a=partes(mascara),b=partes(lote);
 return completo(lote)&&a.length===b.length&&a.every((p,i)=>desconhecido(p)||p===b[i]);
};
// Migra a memória anterior (SKU/lote) sem perder lotes ou confirmações.
export function normalizarMemoriaLotes(memoria){
 const registros=new Map();
 for(const x of Array.isArray(memoria)?memoria:[]){
  const lote=norm(x?.lote);
  if(!completo(lote))continue;
  const manual=x.manual===true,anterior=registros.get(lote);
  if(!anterior||(!manual&&anterior.manual))registros.set(lote,manual?{lote,manual:true}:{lote});
 }
 return [...registros.values()];
}
export function reconciliarLotes({rom=[],dir=[],cd=[],pari=[],referencias=[],memoria=[],aviarios=[],confirmacoes={}}){
 const indice=new Map(),falhas=[],recuperados=[],novaMemoria=new Map();
 const registrar=(itens,fonte)=>{
  for(const x of itens){
   const lote=norm(x?.lote);
   if(!completo(lote))continue;
   const k=lote,manual=fonte==='Memória local'&&x.manual===true;
   if(!indice.has(k))indice.set(k,{lote,fontes:new Set(),automatico:false});
   const ref=indice.get(k);ref.fontes.add(manual?'Memória — confirmação manual':fonte);
   if(!manual)ref.automatico=true;
   const anterior=novaMemoria.get(k);
   if(!anterior||(!manual&&anterior.manual))novaMemoria.set(k,manual?{lote,manual:true}:{lote});
  }
 };
 registrar(Array.isArray(memoria)?memoria:[],'Memória local');
 registrar(rom,'Romaneio');registrar(pari,'Estoque PariPassu');
 registrar(dir,'Direcionado');registrar(cd,'Disponível CD');registrar(referencias,'Disponível Fazenda (referência)');
 const refs=[...indice.values()];
 const resolver=(itens,fonte)=>itens.flatMap((x,i)=>{
  if(!mascarado(x.lote))return [x];
  const sku=norm(x.sku),mascara=norm(x.lote),id=JSON.stringify([fonte,i,sku,mascara]);
  const exatos=refs.filter(ref=>coincide(mascara,ref.lote));
  const candidatos=new Map();
  const sugerir=(lote,descricao)=>{if(!candidatos.has(lote))candidatos.set(lote,new Set());candidatos.get(lote).add(descricao);};
  for(const ref of exatos)sugerir(ref.lote,[...ref.fontes].join(' + '));
  // Histórico do aviário (segundo segmento): somente sugestão, nunca
  // completar automaticamente a partir de outra data.
  const a=partes(mascara);
  if(a.length===5&&/^L\d+$/.test(a[0])&&desconhecido(a[1])&&a.slice(2).every(p=>/^\d+$/.test(p))){
   for(const ref of (Array.isArray(aviarios)?aviarios:[])){
    const base=norm(ref?.base),aviario=norm(ref?.aviario);
    if(base===a[0]&&/^\d+$/.test(aviario))sugerir([base,aviario,...a.slice(2)].join('.'),'Aviário cadastrado localmente — '+base+'.'+aviario);
   }
   for(const ref of refs){
    const b=partes(ref.lote);
    if(b.length!==5||a[0]!==b[0]||!/^\d+$/.test(b[1]))continue;
    const sugerido=[a[0],b[1],...a.slice(2)].join('.');
    if(!candidatos.has(sugerido))sugerir(sugerido,'Aviário histórico '+b[1]+' — referência '+ref.lote);
   }
  }
  const lista=[...candidatos].map(([lote,f])=>({lote,referencias:[...f].join('; ')}));
  const escolhido=norm(confirmacoes[id]),manual=Boolean(escolhido&&coincide(mascara,escolhido));
  const auto=exatos.length===1&&exatos[0].automatico?exatos[0]:null;
  const registro={id,fonte,linha:x.linha,sku:x.sku,lote:x.lote,produto:x.produto,origem:x.origem,quantidade:x.saldo,unidade:'caixas',candidatos:lista};
  if(!manual&&!auto){
   falhas.push({...registro,motivo:lista.length?'Lote a confirmar: '+lista.map(c=>c.lote).join(' / ')+'. Conferir lote original.':'Nenhum lote completo correspondente. Informe o lote conferido manualmente.'});
   return [];
  }
  const lote=manual?escolhido:auto.lote;
  recuperados.push({...registro,loteCompleto:lote,referencias:manual?'Confirmação manual': [...auto.fontes].join(' + ')});
  if(manual&&!novaMemoria.has(lote))novaMemoria.set(lote,{lote,manual:true});
  return [{...x,lote}];
 });
 const resolvidos={rom:resolver(rom,'Romaneio'),dir:resolver(dir,'Direcionado'),cd:resolver(cd,'Disponível CD'),pari:resolver(pari,'Estoque PariPassu')};
 return {...resolvidos,falhas,recuperados,memoria:[...novaMemoria.values()]};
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
