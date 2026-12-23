import {norm,extrairRomaneio,extrairDirecionado,extrairCD,extrairParipassu,comparar,classificarFalhas,reconciliarLotes,coincide,normalizarMemoriaLotes} from './motor.mjs?v=1.0.6';
const $=id=>document.getElementById(id),ids=['rom','dir','pari'];let resultado=[],conferido=false,importacao=null;let confirmacoes={};
const fmt=n=>n==null?'—':typeof n==='number'?n.toLocaleString('pt-BR',{maximumFractionDigits:6}):n;
const soma=(a,c)=>a.reduce((s,x)=>s+(x[c]||0),0);
const valores=r=>[r.sku,r.lote,importacao?.enviados.rom?r.romaneio:null,importacao?.enviados.dir?r.direcionado:null,importacao?.enviados.dir?r.cd:null,importacao?.enviados.dir?r.sobreposicao:null,r.esperado,r.paripassu,r.falta,r.revisar?'A REVISAR — '+r.tipo+' (provisório)':r.tipo,r.revisar?'Ver falhas na importação':r.origem];
const cabFalhas=['Fonte','Arquivo','Aba','Linha Excel','SKU','Lote','Produto','Origem','Quantidade','Unidade','Rastreamento','Motivo','Candidatos'];
const valoresFalha=f=>[f.fonte,f.arquivo,f.aba,f.linha??'',f.sku??'',f.lote??'',f.produto??'',f.origem??'',f.quantidade??'',f.unidade??'',f.rastro??'',f.motivo,(f.candidatos||[]).map(c=>c.lote+' — '+c.referencias).join(' | ')];
function mostrarFalhas(){
 const falhas=importacao?.falhas||[],b=$('listaFalhas');b.replaceChildren();$('painelFalhas').hidden=!falhas.length;
 $('qtdFalhas').textContent=String(falhas.length);
 for(const f of falhas){
  const tr=b.insertRow();for(const v of valoresFalha(f))tr.insertCell().textContent=v===''?'—':String(v??'—');
  const td=tr.insertCell();
  if(f.id){
   const seletor=document.createElement('select'),op=document.createElement('option');
   op.value='';op.textContent='Escolher candidato';seletor.appendChild(op);
   for(const c of f.candidatos){const opt=document.createElement('option');opt.value=c.lote;opt.textContent=c.lote;seletor.appendChild(opt);}
   const entrada=document.createElement('input');entrada.type='text';entrada.placeholder='Lote completo conferido';entrada.setAttribute('aria-label','Lote completo para '+f.sku+' '+f.lote);
   seletor.onchange=()=>{entrada.value=seletor.value;};
   const botao=document.createElement('button');botao.textContent='Confirmar lote';botao.className='secondary';
   botao.onclick=async()=>{
    const lote=norm(entrada.value);
    if(!coincide(f.lote,lote)){status('Lote inválido: mantenha todos os segmentos conhecidos e preencha os X.','warn');return;}
    if(!confirm('Confirmar '+lote+' para SKU '+f.sku+' ('+f.fonte+', linha '+(f.linha??'—')+')?'))return;
    confirmacoes[f.id]=lote;await $('conferir').onclick();
   };
   td.appendChild(seletor);td.appendChild(entrada);td.appendChild(botao);
  }
 }
}
const cab=['SKU','Lote completo','Romaneio (cx)','Direcionado (cx)','CD (cx)','Repetidas CD (cx)','Esperado (cx)','PariPassu (cx)','Faltantes (cx)','Situação','Origem'];
function filtrar(){const q=norm($('busca').value),f=$('filtro').value;return resultado.filter(r=>(!q||norm(r.sku+' '+r.lote).includes(q))&&(f==='todos'||(f==='faltas'&&(r.falta>1e-9||r.revisar))||(f==='revisar'&&r.revisar)||(f==='ok'&&!r.revisar&&r.falta!==null&&r.falta<=1e-9)));}
function render(){const b=$('linhas');b.replaceChildren();for(const r of filtrar()){const tr=b.insertRow();tr.className=r.revisar?'possivel':r.falta>1e-9?'falta':'';for(const [i,v] of valores(r).entries()){const td=tr.insertCell();td.textContent=fmt(v);if(i===8&&v>1e-9&&!r.revisar)td.className='falta-val';}}
 if(!b.rows.length){const td=b.insertRow().insertCell();td.className='empty';td.colSpan=11;td.textContent=conferido?'Nenhum registro corresponde ao filtro.':'Aguardando planilhas.';}
 const verificados=resultado.filter(r=>!r.revisar),comparavel=conferido&&importacao?.enviados.pari;
 $('kTotalRotulo').textContent=conferido&&!comparavel?'SKU / lotes consolidados sem falhas':'SKU / lotes conferidos sem falhas';
 $('kTotal').textContent=conferido?fmt(verificados.length):'—';
 $('kFalta').textContent=comparavel?fmt(verificados.filter(r=>r.falta>1e-9).length):'—';
 $('kMin').textContent=comparavel?fmt(soma(verificados,'falta')):'—';
 $('kMax').textContent=conferido&&importacao?.enviados.dir?fmt(soma(verificados,'sobreposicao')):'—';
 $('exportar').disabled=!conferido;

}
const status=(t,c='')=>{$('status').textContent=t;$('status').className=c;};
const nomes={rom:'Romaneio',dir:'Direcionamento',pari:'Estoque PariPassu'};
const chaveMemoria='conferencia-paripassu-lotes-v1',chaveAviarios='conferencia-paripassu-aviarios-v1';
function lerLista(chave){try{const dados=JSON.parse(localStorage.getItem(chave)||'[]');return Array.isArray(dados)?dados:[];}catch{return [];}}
function lerMemoria(){return normalizarMemoriaLotes(lerLista(chaveMemoria));}
function lerAviarios(){return lerLista(chaveAviarios);}
function salvarLista(chave,lista){try{localStorage.setItem(chave,JSON.stringify(lista));return true;}catch{return false;}}
function salvarMemoria(lotes){const ok=salvarLista(chaveMemoria,normalizarMemoriaLotes(lotes));mostrarMemoria();return ok;}
const loteValido=lote=>/^L\d+\.\d+\.\d{2}\.\d{2}\.\d{2,4}$/.test(lote);
function mostrarMemoria(){
 const lotes=lerMemoria(),aviarios=new Map(),filtro=norm($('buscaMemoria').value);
 for(const x of lerAviarios()){const base=norm(x?.base),aviario=norm(x?.aviario);if(/^L\d+$/.test(base)&&/^\d+$/.test(aviario))aviarios.set(base+'.'+aviario,{base,aviario,origem:'Cadastro manual'});}
 for(const x of lotes){const lote=norm(x?.lote);if(!loteValido(lote))continue;
  const [base,aviario]=lote.split('.'),chave=base+'.'+aviario;
  if(!aviarios.has(chave))aviarios.set(chave,{base,aviario,origem:'Lote registrado'});
 }
 $('contagemMemoria').textContent=lotes.length+' lotes · '+aviarios.size+' vínculos de aviário';
 const tabela=$('listaMemoria'),ta=$('listaAviarios');tabela.replaceChildren();ta.replaceChildren();
 const linha=(t,valores)=>{const tr=t.insertRow();for(const v of valores)tr.insertCell().textContent=v;};
 for(const x of lotes.filter(x=>x&&(!filtro||norm(x.lote).includes(filtro))).sort((a,b)=>norm(a.lote).localeCompare(norm(b.lote),'pt-BR'))){
  const lote=norm(x.lote);linha(tabela,[lote,loteValido(lote)?lote.split('.')[1]:'—',x.manual?'Confirmação / cadastro manual':'Planilha importada']);
 }
 for(const x of [...aviarios.values()].sort((a,b)=>(a.base+'.'+a.aviario).localeCompare(b.base+'.'+b.aviario,'pt-BR'))){
  if(!filtro||norm(x.base+' '+x.aviario+' '+x.base+'.'+x.aviario).includes(filtro))linha(ta,[x.base,x.aviario,x.origem]);
 }
}
const statusMemoria=t=>{$('statusMemoria').textContent=t;};
$('cadastrarLote').onclick=()=>{
 const lote=norm($('memLote').value);
 if(!loteValido(lote)){statusMemoria('Informe o lote completo no formato L25.08.09.12.26.');return;}
 const lista=lerMemoria();
 if(lista.some(x=>norm(x?.lote)===lote)){statusMemoria('Este lote já está na memória.');return;}
 if(!salvarMemoria([...lista,{lote,manual:true}])){statusMemoria('Não foi possível gravar no navegador.');return;}
 $('memLote').value='';statusMemoria('Lote cadastrado. Será usado como sugestão nas próximas conferências.');
};
$('cadastrarAviario').onclick=()=>{
 const base=norm($('memBase').value),aviario=norm($('memAviario').value);
 if(!/^L\d+$/.test(base)||!/^\d+$/.test(aviario)){statusMemoria('Informe o lote base (ex.: L25) e o aviário numérico (ex.: 08).');return;}
 const lista=lerAviarios();
 if(lista.some(x=>norm(x?.base)===base&&norm(x?.aviario)===aviario)){statusMemoria('Este vínculo já está cadastrado.');return;}
 if(!salvarLista(chaveAviarios,[...lista,{base,aviario}])){statusMemoria('Não foi possível gravar no navegador.');return;}
 $('memBase').value='';$('memAviario').value='';mostrarMemoria();statusMemoria('Aviário cadastrado. Será usado como sugestão nas próximas conferências.');
};
$('buscaMemoria').oninput=mostrarMemoria;
const memoriaAnterior=lerLista(chaveMemoria),memoriaMigrada=normalizarMemoriaLotes(memoriaAnterior);
if(JSON.stringify(memoriaAnterior)!==JSON.stringify(memoriaMigrada)&&!salvarLista(chaveMemoria,memoriaMigrada))statusMemoria('Não foi possível atualizar a memória local. Os registros existentes foram preservados.');
mostrarMemoria();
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
  const enviados=Object.fromEntries(ids.map(id=>[id,Boolean($(id).files[0])]));
  if(Object.values(enviados).filter(Boolean).length<2){status('Selecione pelo menos duas planilhas para iniciar.','warn');return;}
  const arquivos=ids.map(id=>$(id).files[0]?.name||'Não enviada');
  importacao={arquivos,enviados,avisos:[],falhas:[]};
  const wbs=await Promise.allSettled(ids.map(id=>enviados[id]?workbook(id):Promise.resolve(null)));
  const locais={},referencias=[];
  const carregar=(id,aba,fonte,leitor,vazio,unica=false)=>{
   if(!enviados[id])return vazio;
   let local={fonte,arquivo:arquivos[ids.indexOf(id)],aba};
   const onFalha=f=>importacao.falhas.push({...local,...f});
   try{
    const wb=wbs[ids.indexOf(id)];if(wb.status==='rejected')throw wb.reason;
    const s=sheet(wb.value,aba,unica);local={...local,aba:s.aba};locais[fonte]=local;
    return leitor(s.linhas,{onFalha,onReferencia:r=>referencias.push(r)});
   }catch(e){onFalha({motivo:e.message||String(e)});return vazio;}
  };
  const rom=carregar('rom','Romaneio Total','Romaneio',extrairRomaneio,[],true),
   dir=carregar('dir','f_direcionado_comercial','Direcionado',extrairDirecionado,[]),
   cd=carregar('dir','f_disponivel','Disponível CD',extrairCD,[]),
   p=carregar('pari','1. Estoque','Estoque PariPassu',extrairParipassu,{itens:[]});
  const lotes=reconciliarLotes({rom,dir,cd,pari:p.itens,referencias,memoria:lerMemoria(),aviarios:lerAviarios(),confirmacoes});
  if(!salvarMemoria(lotes.memoria))importacao.avisos.push('Memória local indisponível. A recuperação de lotes usa as referências das planilhas atuais.');
  importacao.falhas.push(...lotes.falhas.map(f=>({...locais[f.fonte],...f})));
  importacao.recuperados=lotes.recuperados.map(f=>({...locais[f.fonte],...f}));
  resultado=classificarFalhas(comparar(lotes.rom,lotes.dir,lotes.cd,lotes.pari),importacao.falhas);conferido=true;
  if(importacao.recuperados.length)importacao.avisos.push(importacao.recuperados.length+' linha(s) com X recuperadas por referência ou confirmação manual. Veja a aba Lotes recuperados no Excel.');
  if(!enviados.pari){
   resultado=resultado.map(r=>({...r,paripassu:null,falta:null,tipo:'Não comparado — PariPassu não enviado',origem:'Sem comparação com PariPassu'}));
   $('filtro').value='todos';
   importacao.avisos.push('Estoque PariPassu não enviado: volumes do Romaneio e Direcionamento/CD consolidados, sem calcular faltas no PariPassu.');
  }else{
   if(!enviados.rom)importacao.avisos.push('Romaneio não enviado: somente Direcionado e Disponível CD comparados com PariPassu.');
   if(!enviados.dir)importacao.avisos.push('Direcionamento não enviado: somente Romaneio comparado com PariPassu.');
  }
  if(p.caixasFracionadas)importacao.avisos.push(p.caixasFracionadas+' saldos fracionados (ovos/caixa), sem arredondamento no cálculo.');
  if(p.estojosAvulsosIgnorados)importacao.avisos.push(p.estojosAvulsosIgnorados+' linhas de estojos avulsos de 10 ovos desconsideradas: não são caixas fechadas.');
  if(p.industriaisIgnorados)importacao.avisos.push(p.industriaisIgnorados+' linhas industriais ignoradas conforme regra original.');
  const nf=importacao.falhas.length,nr=resultado.filter(r=>r.revisar).length;
  if(nf)importacao.avisos.unshift('Os volumes das linhas com falha não foram presumidos. Lotes potencialmente afetados ficam em amarelo e não compõem os indicadores confirmados.');
  $('avisos').textContent=importacao.avisos.join('\n');$('avisos').hidden=!importacao.avisos.length;
  const volume=(id,lista)=>enviados[id]?fmt(soma(lista,'saldo'))+' cx':'Não enviado';
  $('resumoFontes').textContent='Volumetria das linhas válidas — Romaneio: '+volume('rom',lotes.rom)+' · Direcionado: '+volume('dir',lotes.dir)+' · CD (bruto): '+volume('dir',lotes.cd)+' · PariPassu identificado: '+volume('pari',lotes.pari)+'.';
  const acao=enviados.pari?'Conferência':'Consolidação';
  status(nf?acao+' parcial: '+nf+' falha(s) de importação · '+nr+' SKU/lote(s) a revisar · '+(resultado.length-nr)+' SKU/lote(s) processados normalmente. Veja as falhas abaixo.':acao+' concluída com as '+Object.values(enviados).filter(Boolean).length+' planilhas enviadas.'+(!enviados.pari?' Sem apuração de faltas no PariPassu.':' Nenhum estoque alterado.'),nf?'warn':'');
  mostrarFalhas();render();
 }catch(e){status('Não foi possível calcular a conferência: '+e.message,'error');mostrarFalhas();render();}
 finally{$('conferir').disabled=false;for(const id of [...ids,'limpar','atualizar'])$(id).disabled=false;}};
$('atualizar').onclick=()=>{
 if(ids.some(id=>$(id).files.length)&&!confirm('A atualização recarregará a página. Baixe o Excel antes, caso ainda não tenha salvo. Será necessário selecionar novamente as planilhas. Atualizar agora?'))return;
 $('atualizar').disabled=true;const url=new URL(location.href);const versao=$('atualizar').dataset.version;if(versao)url.searchParams.set('v',versao.replace(/^v/,''));url.searchParams.set('_',Date.now().toString());location.replace(url.href);
};
for(const id of ids)$(id).addEventListener('change',()=>{confirmacoes={};invalidar();$('filtro').value='faltas';status('Dados alterados. Clique em CONFERIR ESTOQUE.');});
$('filtro').onchange=render;$('busca').oninput=render;
$('limpar').onclick=()=>{if(!confirm('Limpar arquivos e resultado desta conferência?'))return;confirmacoes={};for(const id of ids)$(id).value='';$('busca').value='';invalidar();status('Selecione pelo menos duas planilhas para iniciar.');};
$('exportar').onclick=()=>{if(!conferido)return;const w=XLSX.utils.book_new(),linhas=filtrar(),s=XLSX.utils.aoa_to_sheet([cab,...linhas.map(valores)]);
 s['!cols']=[{wch:12},{wch:22},...Array.from({length:7},()=>({wch:18})),{wch:38},{wch:53}];
 XLSX.utils.book_append_sheet(w,s,'Conferência');const info=XLSX.utils.aoa_to_sheet([['Arquivos',...importacao.arquivos],['Regra','Romaneio + Direcionado + Disponível CD - sobreposição Direcionado CD / Disponível CD'],['Filtro',$('filtro').selectedOptions[0].textContent],['Avisos',...importacao.avisos],['Lotes recuperados',importacao.recuperados.length],['Falhas de importação',importacao.falhas.length],['SKU/lotes a revisar',resultado.filter(r=>r.revisar).length]]);
 XLSX.utils.book_append_sheet(w,info,'Critérios');
 if(importacao.falhas.length){
  const f=XLSX.utils.aoa_to_sheet([cabFalhas,...importacao.falhas.map(valoresFalha)]);
  f['!cols']=[{wch:22},{wch:36},{wch:28},{wch:12},{wch:14},{wch:24},{wch:48},{wch:18},{wch:14},{wch:12},{wch:28},{wch:62},{wch:75}];
  XLSX.utils.book_append_sheet(w,f,'Falhas na importação');
 }
 if(importacao.recuperados.length){
  const l=XLSX.utils.aoa_to_sheet([['Fonte','Arquivo','Aba','Linha Excel','SKU','Lote original','Lote completo','Caixas','Referências'],...importacao.recuperados.map(f=>[f.fonte,f.arquivo,f.aba,f.linha??'',f.sku,f.lote,f.loteCompleto,f.quantidade,f.referencias])]);
  l['!cols']=[{wch:22},{wch:36},{wch:28},{wch:12},{wch:14},{wch:24},{wch:24},{wch:12},{wch:52}];
  XLSX.utils.book_append_sheet(w,l,'Lotes recuperados');
 }
 XLSX.writeFile(w,'Conferencia_PariPassu_'+new Date().toISOString().slice(0,10)+'.xlsx');};
