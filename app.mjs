import {norm,extrairRomaneio,extrairDirecionado,extrairCD,extrairParipassu,comparar,classificarFalhas} from './motor.mjs?v=1.0.1';
const $=id=>document.getElementById(id),ids=['rom','dir','pari'];let resultado=[],conferido=false,importacao=null;
const fmt=n=>typeof n==='number'?n.toLocaleString('pt-BR',{maximumFractionDigits:6}):n;
const soma=(a,c)=>a.reduce((s,x)=>s+(x[c]||0),0);
const valores=r=>[r.sku,r.lote,r.romaneio,r.direcionado,r.cd,r.sobreposicao,r.esperado,r.paripassu,r.falta,r.revisar?'A REVISAR — '+r.tipo+' (provisório)':r.tipo,r.revisar?'Ver falhas na importação':r.origem];
const cabFalhas=['Fonte','Arquivo','Aba','Linha Excel','SKU','Lote','Produto','Origem','Quantidade','Unidade','Rastreamento','Motivo'];
const valoresFalha=f=>[f.fonte,f.arquivo,f.aba,f.linha??'',f.sku??'',f.lote??'',f.produto??'',f.origem??'',f.quantidade??'',f.unidade??'',f.rastro??'',f.motivo];
function mostrarFalhas(){
 const falhas=importacao?.falhas||[],b=$('listaFalhas');b.replaceChildren();$('painelFalhas').hidden=!falhas.length;
 $('qtdFalhas').textContent=String(falhas.length);
 for(const f of falhas){const tr=b.insertRow();for(const v of valoresFalha(f))tr.insertCell().textContent=v===''?'—':String(v??'—');}
}
const cab=['SKU','Lote completo','Romaneio (cx)','Direcionado (cx)','CD (cx)','Repetidas CD (cx)','Esperado (cx)','PariPassu (cx)','Faltantes (cx)','Situação','Origem'];
function filtrar(){const q=norm($('busca').value),f=$('filtro').value;return resultado.filter(r=>(!q||norm(r.sku+' '+r.lote).includes(q))&&(f==='todos'||(f==='faltas'&&(r.falta>1e-9||r.revisar))||(f==='revisar'&&r.revisar)||(f==='ok'&&!r.revisar&&r.falta<=1e-9)));}
function render(){const b=$('linhas');b.replaceChildren();for(const r of filtrar()){const tr=b.insertRow();tr.className=r.revisar?'possivel':r.falta>1e-9?'falta':'';for(const [i,v] of valores(r).entries()){const td=tr.insertCell();td.textContent=fmt(v);if(i===8&&v>1e-9&&!r.revisar)td.className='falta-val';}}
 if(!b.rows.length){const td=b.insertRow().insertCell();td.className='empty';td.colSpan=11;td.textContent=conferido?'Nenhum registro corresponde ao filtro.':'Aguardando planilhas.';}
 const verificados=resultado.filter(r=>!r.revisar);$('kTotal').textContent=conferido?fmt(verificados.length):'—';$('kFalta').textContent=conferido?fmt(verificados.filter(r=>r.falta>1e-9).length):'—';$('kMin').textContent=conferido?fmt(soma(verificados,'falta')):'—';$('kMax').textContent=conferido?fmt(soma(verificados,'sobreposicao')):'—';$('exportar').disabled=!conferido;
}
const status=(t,c='')=>{$('status').textContent=t;$('status').className=c;};
const nomes={rom:'Romaneio',dir:'Direcionamento',pari:'Estoque PariPassu'};
async function workbook(id){
 const f=$(id).files[0];if(!f)throw Error('Selecione a planilha '+nomes[id]+'.');
 return XLSX.read(await f.arrayBuffer(),{type:'array'});
}
function sheet(w,nome,permitirUnica=false){
 const n=w.SheetNames.find(s=>norm(s)===norm(nome))||(permitirUnica&&w.SheetNames.length===1?w.SheetNames[0]:null);
 if(!n)throw Error('Aba '+nome+' não encontrada.');
 // Começar na linha 1, inclusive vazias, para reportar o número real do Excel.
 return {aba:n,linhas:XLSX.utils.sheet_to_json(w.Sheets[n],{header:1,defval:'',raw:true,range:0,blankrows:true})};
}
function invalidar(){resultado=[];conferido=false;importacao=null;$('avisos').hidden=true;$('avisos').textContent='';$('resumoFontes').textContent='';mostrarFalhas();render();}
$('conferir').onclick=async()=>{invalidar();$('conferir').disabled=true;
 for(const id of [...ids,'limpar','atualizar'])$(id).disabled=true;
 try{
  if(typeof XLSX==='undefined')throw Error('Biblioteca Excel indisponível. Atualize a página.');
  const arquivos=ids.map(id=>$(id).files[0]?.name||'Não selecionado');
  importacao={arquivos,avisos:[],falhas:[]};
  const wbs=await Promise.allSettled(ids.map(workbook));
  const carregar=(id,aba,fonte,leitor,vazio,unica=false)=>{
   let local={fonte,arquivo:arquivos[ids.indexOf(id)],aba};
   const onFalha=f=>importacao.falhas.push({...local,...f});
   try{
    const wb=wbs[ids.indexOf(id)];if(wb.status==='rejected')throw wb.reason;
    const s=sheet(wb.value,aba,unica);local={...local,aba:s.aba};
    return leitor(s.linhas,{onFalha});
   }catch(e){onFalha({motivo:e.message||String(e)});return vazio;}
  };
  const rom=carregar('rom','Romaneio Total','Romaneio',extrairRomaneio,[],true),
   dir=carregar('dir','f_direcionado_comercial','Direcionado',extrairDirecionado,[]),
   cd=carregar('dir','f_disponivel','Disponível CD',extrairCD,[]),
   p=carregar('pari','1. Estoque','Estoque PariPassu',extrairParipassu,{itens:[]});
  resultado=classificarFalhas(comparar(rom,dir,cd,p.itens),importacao.falhas);conferido=true;
  if(p.caixasFracionadas)importacao.avisos.push(p.caixasFracionadas+' saldos fracionados (ovos/caixa), sem arredondamento no cálculo.');
  if(resultado.some(r=>/\.XX\./i.test(r.lote)))importacao.avisos.push('Há lotes com XX. A conferência utiliza o lote exatamente como consta nas planilhas e não presume equivalência com outros códigos.');
  if(p.industriaisIgnorados)importacao.avisos.push(p.industriaisIgnorados+' linhas industriais ignoradas conforme regra original.');
  const nf=importacao.falhas.length,nr=resultado.filter(r=>r.revisar).length;
  if(nf)importacao.avisos.unshift('Os volumes das linhas com falha não foram presumidos. Lotes potencialmente afetados ficam em amarelo, com faltas provisórias, sem compor os indicadores de faltas confirmadas.');
  $('avisos').textContent=importacao.avisos.join('\n');$('avisos').hidden=!importacao.avisos.length;
  $('resumoFontes').textContent='Volumetria das linhas válidas — Romaneio: '+fmt(soma(rom,'saldo'))+' cx · Direcionado: '+fmt(soma(dir,'saldo'))+' cx · CD (bruto): '+fmt(soma(cd,'saldo'))+' cx · PariPassu identificado: '+fmt(soma(p.itens,'saldo'))+' cx.';
  status(nf?'Conferência parcial: '+nf+' falha(s) de importação · '+nr+' SKU/lote(s) a revisar · '+(resultado.length-nr)+' SKU/lote(s) conferidos normalmente. Veja as falhas abaixo.':'Conferência concluída. Nenhum estoque alterado.',nf?'warn':'');
  mostrarFalhas();render();
 }catch(e){status('Não foi possível calcular a conferência: '+e.message,'error');mostrarFalhas();render();}
 finally{$('conferir').disabled=false;for(const id of [...ids,'limpar','atualizar'])$(id).disabled=false;}};
$('atualizar').onclick=()=>{
 if(ids.some(id=>$(id).files.length)&&!confirm('Atualizar o sistema? Será necessário selecionar novamente as planilhas.'))return;
 const url=new URL(location.href);url.searchParams.set('atualizar',Date.now().toString());location.replace(url.href);
};
for(const id of ids)$(id).addEventListener('change',()=>{invalidar();status('Dados alterados. Clique em CONFERIR ESTOQUE.');});
$('filtro').onchange=render;$('busca').oninput=render;
$('limpar').onclick=()=>{if(!confirm('Limpar arquivos e resultado desta conferência?'))return;for(const id of ids)$(id).value='';$('busca').value='';invalidar();status('Selecione os três arquivos para iniciar.');};
$('exportar').onclick=()=>{if(!conferido)return;const w=XLSX.utils.book_new(),linhas=filtrar(),s=XLSX.utils.aoa_to_sheet([cab,...linhas.map(valores)]);
 s['!cols']=[{wch:12},{wch:22},...Array.from({length:7},()=>({wch:18})),{wch:38},{wch:53}];
 XLSX.utils.book_append_sheet(w,s,'Conferência');const info=XLSX.utils.aoa_to_sheet([['Arquivos',...importacao.arquivos],['Regra','Romaneio + Direcionado + Disponível CD - sobreposição Direcionado CD / Disponível CD'],['Filtro',$('filtro').selectedOptions[0].textContent],['Avisos',...importacao.avisos],['Falhas de importação',importacao.falhas.length],['SKU/lotes a revisar',resultado.filter(r=>r.revisar).length]]);
 XLSX.utils.book_append_sheet(w,info,'Critérios');
 if(importacao.falhas.length){
  const f=XLSX.utils.aoa_to_sheet([cabFalhas,...importacao.falhas.map(valoresFalha)]);
  f['!cols']=[{wch:22},{wch:36},{wch:28},{wch:12},{wch:14},{wch:24},{wch:48},{wch:18},{wch:14},{wch:12},{wch:28},{wch:62}];
  XLSX.utils.book_append_sheet(w,f,'Falhas na importação');
 }
 XLSX.writeFile(w,'Conferencia_PariPassu_'+new Date().toISOString().slice(0,10)+'.xlsx');};
