import { conferirEstoques } from './conferencia-estoques.mjs';
import { extrairParipassu } from './leitor-paripassu.mjs?v=1.0.10';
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
function encontrar(linhas, campos, nome, aliases={}){
 const canonico=c=>{const valor=header(c);for(const [campo,nomes] of Object.entries(aliases))if(nomes.includes(valor))return campo;return valor;};
 const i=linhas.findIndex(r=>campos.every(f=>r.some(c=>canonico(c)===f)));
 if(i<0)throw Error(nome+': cabeçalho obrigatório não encontrado ('+campos.join(', ')+').');
 const h=linhas[i].map(canonico);
 for(const campo of Object.keys(aliases))if(h.filter(x=>x===campo).length!==1)throw Error(nome+': cabeçalho ambíguo para '+campo+'. Informe uma única coluna de caixas.');
 return {i,h,registros:linhas.slice(i+1)};
}
function lerOrigem(linhas, modo,{onFalha,onReferencia}={}){
 const isCD=modo==='cd';
 const campos=['ORIGEM','TIPO PRODUTO','LOTE',isCD?'QUANTIDADE (CXS)':'QUANTIDADE'];
 const nome=isCD?'f_disponivel':'f_direcionado_comercial';
 const {i,h,registros}=encontrar(linhas,campos,nome,isCD?{}:{QUANTIDADE:['QUANTIDADE (CXS)']});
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
// Vínculos reutilizáveis: somente lote base e aviário, sem SKU ou postura.
export function normalizarMemoriaLotes(...listas){
 const registros=new Map();
 for(const lista of listas)for(const x of Array.isArray(lista)?lista:[]){
  const lote=norm(x?.lote);
  const par=/^L\d+\.\d+\.\d{2}\.\d{2}\.\d{2,4}$/.test(lote)?partes(lote):null;
  const base=norm(par?par[0]:x?.base),aviario=norm(par?par[1]:x?.aviario);
  if(!/^L\d+$/.test(base)||!/^\d+$/.test(aviario))continue;
  registros.set(base+'.'+aviario,{base,aviario});
 }
 return [...registros.values()];
}
export function reconciliarLotes({rom=[],dir=[],cd=[],pari=[],referencias=[],memoria=[],aviarios=[],confirmacoes={},jlRefsAutoridade=[]}){
 const indice=new Map(),falhas=[],recuperados=[];
 const historico=normalizarMemoriaLotes(memoria,aviarios);
 const registrar=(itens,fonte)=>{
  for(const x of itens){
   const lote=norm(x?.lote);
   if(!completo(lote))continue;
   if(!indice.has(lote))indice.set(lote,{lote,fontes:new Set()});
   indice.get(lote).fontes.add(fonte);
  }
 };
 registrar(rom,'Romaneio');registrar(pari,'Estoque PariPassu');
 registrar(dir,'Direcionado');registrar(cd,'Disponível CD');registrar(referencias,'Disponível Fazenda (referência)');
 const refs=[...indice.values()];
 const novaMemoria=normalizarMemoriaLotes(historico,refs);
 const confirmados=[];
 const resolver=(itens,fonte)=>itens.flatMap((x,i)=>{
  if(!mascarado(x.lote))return [x];
  const sku=norm(x.sku),mascara=norm(x.lote),id=JSON.stringify([fonte,i,sku,mascara]);
  const exatos=refs.filter(ref=>coincide(mascara,ref.lote));
  const candidatos=new Map();
  const jlMemoriaVerificada=new Set();
  const sugerir=(lote,descricao)=>{if(!candidatos.has(lote))candidatos.set(lote,new Set());candidatos.get(lote).add(descricao);};
  for(const ref of exatos)sugerir(ref.lote,[...ref.fontes].join(' + '));
  // Histórico do aviário (segundo segmento): somente sugestão, nunca
  // completar automaticamente a partir de outra data.
  const a=partes(mascara);
  if(a.length===5&&/^L\d+$/.test(a[0])&&desconhecido(a[1])&&a.slice(2).every(p=>/^\d+$/.test(p))){
   const jlMemoriaComprovada=normalizarMemoriaLotes(historico,pari,jlRefsAutoridade);
   const jlCandidatosFonte=normalizarMemoriaLotes(novaMemoria,jlRefsAutoridade);
   for(const ref of jlCandidatosFonte){
    if(ref.base!==a[0])continue;
    const sugerido=[ref.base,ref.aviario,...a.slice(2)].join('.');
    if(jlMemoriaComprovada.some(jlRegistro=>jlRegistro.base===ref.base&&jlRegistro.aviario===ref.aviario))jlMemoriaVerificada.add(sugerido);
    if(!candidatos.has(sugerido))sugerir(sugerido,'Vínculo de aviário — '+ref.base+'.'+ref.aviario);
   }
  }
  const lista=[...candidatos].map(([lote,f])=>({lote,referencias:[...f].join('; ')}));
  const escolhido=norm(confirmacoes[id]),manual=Boolean(escolhido&&coincide(mascara,escolhido));
  const auto=exatos.length===1?exatos[0]:(exatos.length===0&&lista.length===1&&jlMemoriaVerificada.has(lista[0].lote)?{lote:lista[0].lote,fontes:new Set(["Vínculo comprovado — "+lista[0].referencias])}:null);
  const registro={id,fonte,linha:x.linha,sku:x.sku,lote:x.lote,produto:x.produto,origem:x.origem,quantidade:x.saldo,unidade:'caixas',candidatos:lista};
  if(!manual&&!auto){
   falhas.push({...registro,motivo:lista.length?'Lote a confirmar: '+lista.map(c=>c.lote).join(' / ')+'. Conferir lote original.':'Nenhum lote completo correspondente. Informe o lote conferido manualmente.'});
   return [];
  }
  const lote=manual?escolhido:auto.lote;
  recuperados.push({...registro,loteCompleto:lote,referencias:manual?'Confirmação manual': [...auto.fontes].join(' + ')});
  if(manual)confirmados.push({lote});
  return [{...x,lote}];
 });
 const resolvidos={rom:resolver(rom,'Romaneio'),dir:resolver(dir,'Direcionado'),cd:resolver(cd,'Disponível CD'),pari:resolver(pari,'Estoque PariPassu')};
 return {...resolvidos,falhas,recuperados,memoria:normalizarMemoriaLotes(novaMemoria,confirmados)};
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
  const sobreposicao=Math.min(a.direcionado,a.cd+a.romaneio);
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
