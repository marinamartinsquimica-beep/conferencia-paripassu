import {norm,extrairRomaneio,extrairDirecionado,extrairCD,extrairParipassu,comparar} from './motor.mjs';
const $=id=>document.getElementById(id),ids=['rom','dir','pari'];let resultado=[],conferido=false,importacao=null;
const fmt=n=>typeof n==='number'?n.toLocaleString('pt-BR',{maximumFractionDigits:6}):n;
const soma=(a,c)=>a.reduce((s,x)=>s+(x[c]||0),0);
const valores=r=>[r.sku,r.lote,r.romaneio,r.direcionado,r.cd,r.sobreposicao,r.esperado,r.paripassu,r.falta,r.tipo,r.origem];
const cab=['SKU','Lote completo','Romaneio (cx)','Direcionado (cx)','CD (cx)','Repetidas CD (cx)','Esperado (cx)','PariPassu (cx)','Faltantes (cx)','Situação','Origem'];
function filtrar(){const q=norm($('busca').value),f=$('filtro').value;return resultado.filter(r=>(!q||norm(r.sku+' '+r.lote).includes(q))&&(f==='todos'||(f==='faltas'&&r.falta>1e-9)||(f==='ok'&&r.falta<=1e-9)));}
function render(){const b=$('linhas');b.replaceChildren();for(const r of filtrar()){const tr=b.insertRow();tr.className=r.falta>1e-9?'falta':'';for(const [i,v] of valores(r).entries()){const td=tr.insertCell();td.textContent=fmt(v);if(i===8&&v>1e-9)td.className='falta-val';}}
 if(!b.rows.length){const td=b.insertRow().insertCell();td.className='empty';td.colSpan=11;td.textContent=conferido?'Nenhum registro corresponde ao filtro.':'Aguardando planilhas.';}
 $('kTotal').textContent=conferido?fmt(resultado.length):'—';$('kFalta').textContent=conferido?fmt(resultado.filter(r=>r.falta>1e-9).length):'—';$('kMin').textContent=conferido?fmt(soma(resultado,'falta')):'—';$('kMax').textContent=conferido?fmt(soma(resultado,'sobreposicao')):'—';$('exportar').disabled=!conferido;
}
const status=(t,c='')=>{$('status').textContent=t;$('status').className=c;};
async function workbook(id){const f=$(id).files[0];if(!f)throw Error('Selecione a planilha '+id+'.');return XLSX.read(await f.arrayBuffer(),{type:'array'});}
function sheet(w,nome,permitirUnica=false){const n=w.SheetNames.find(s=>norm(s)===norm(nome))||(permitirUnica&&w.SheetNames.length===1?w.SheetNames[0]:null);if(!n)throw Error('Aba '+nome+' não encontrada.');return XLSX.utils.sheet_to_json(w.Sheets[n],{header:1,defval:'',raw:true});}
function invalidar(){resultado=[];conferido=false;importacao=null;$('avisos').hidden=true;$('avisos').textContent='';$('resumoFontes').textContent='';render();}
$('conferir').onclick=async()=>{invalidar();$('conferir').disabled=true;try{
 if(typeof XLSX==='undefined')throw Error('Biblioteca Excel indisponível. Verifique a sua conexão.');
 const [rw,dw,pw]=await Promise.all(ids.map(workbook));
 const rom=extrairRomaneio(sheet(rw,'Romaneio Total',true)),dir=extrairDirecionado(sheet(dw,'f_direcionado_comercial')),cd=extrairCD(sheet(dw,'f_disponivel')),p=extrairParipassu(sheet(pw,'1. Estoque'));
 if(p.conflitosRastreabilidade.length)throw Error('PariPassu contém '+p.conflitosRastreabilidade.length+' conflitos de rastreabilidade. Corrija a exportação antes de conferir.');
 resultado=comparar(rom,dir,cd,p.itens);conferido=true;importacao={arquivos:ids.map(id=>$(id).files[0].name),avisos:[]};
 if(p.produtosNaoIdentificados)importacao.avisos.push('ATENÇÃO: '+p.produtosNaoIdentificados+' linhas do PariPassu não puderam ser identificadas. As faltas são provisórias. '+p.divergenciasIdentificacao.join(' | '));
 if(p.caixasFracionadas)importacao.avisos.push(p.caixasFracionadas+' saldos fracionados (ovos/caixa), sem arredondamento no cálculo.');
 if(resultado.some(r=>/\.XX\./i.test(r.lote)))importacao.avisos.push('Há lotes com XX. A conferência utiliza o lote exatamente como consta nas planilhas e não presume equivalência com outros códigos.');
 if(p.industriaisIgnorados)importacao.avisos.push(p.industriaisIgnorados+' linhas industriais ignoradas conforme regra original.');
 $('avisos').textContent=importacao.avisos.join('\n');$('avisos').hidden=!importacao.avisos.length;
 $('resumoFontes').textContent='Romaneio: '+fmt(soma(rom,'saldo'))+' cx · Direcionado: '+fmt(soma(dir,'saldo'))+' cx · CD (bruto): '+fmt(soma(cd,'saldo'))+' cx · PariPassu identificado: '+fmt(soma(p.itens,'saldo'))+' cx.';
 status(p.produtosNaoIdentificados?'Conferência parcial — verifique os avisos.':'Conferência concluída. Nenhum estoque alterado.',p.produtosNaoIdentificados?'warn':'');render();
 }catch(e){invalidar();status('Conferência não realizada: '+e.message,'error');}finally{$('conferir').disabled=false;}};
for(const id of ids)$(id).addEventListener('change',()=>{invalidar();status('Dados alterados. Clique em CONFERIR ESTOQUE.');});
$('filtro').onchange=render;$('busca').oninput=render;
$('limpar').onclick=()=>{if(!confirm('Limpar arquivos e resultado desta conferência?'))return;for(const id of ids)$(id).value='';$('busca').value='';invalidar();status('Selecione os três arquivos para iniciar.');};
$('exportar').onclick=()=>{if(!conferido)return;const w=XLSX.utils.book_new(),linhas=filtrar(),s=XLSX.utils.aoa_to_sheet([cab,...linhas.map(valores)]);
 s['!cols']=[{wch:12},{wch:22},...Array.from({length:7},()=>({wch:18})),{wch:38},{wch:53}];
 XLSX.utils.book_append_sheet(w,s,'Conferência');const info=XLSX.utils.aoa_to_sheet([['Arquivos',...importacao.arquivos],['Regra','Romaneio + Direcionado + Disponível CD - sobreposição Direcionado CD / Disponível CD'],['Filtro',$('filtro').selectedOptions[0].textContent],['Avisos',...importacao.avisos]]);
 XLSX.utils.book_append_sheet(w,info,'Critérios');XLSX.writeFile(w,'Conferencia_PariPassu_'+new Date().toISOString().slice(0,10)+'.xlsx');};
