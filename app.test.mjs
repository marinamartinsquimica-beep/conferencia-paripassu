import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const require=createRequire(import.meta.url),lib=require('./vendor/xlsx.full.min.js');
function workbook(sheets){const w=lib.utils.book_new();for(const [n,a] of sheets)lib.utils.book_append_sheet(w,lib.utils.aoa_to_sheet(a),n);const b=lib.write(w,{bookType:'xlsx',type:'buffer'});return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);}
class El{constructor(){this.rows=[];this.cells=[];this.children=[];this.value='';this.textContent='';this.files=[];this.selectedOptions=[{textContent:'Todos os lotes'}];}replaceChildren(){this.rows=[];}insertRow(){const x=new El();this.rows.push(x);return x;}insertCell(){const x=new El();this.cells.push(x);return x;}appendChild(x){this.children.push(x);}setAttribute(){}addEventListener(){}}
const els=new Map();globalThis.confirm=()=>true;globalThis.document={createElement:()=>new El(),getElementById(id){if(!els.has(id))els.set(id,new El());return els.get(id);}};
const $=id=>document.getElementById(id);let exported;
const cache=new Map();globalThis.localStorage={getItem:k=>cache.get(k)??null,setItem:(k,v)=>cache.set(k,v),removeItem:k=>cache.delete(k)};
globalThis.XLSX={...lib,writeFile(wb){exported=lib.write(wb,{bookType:'xlsx',type:'buffer'});}};
const arquivos={
 rom:workbook([['Romaneio Total',[['SKU','LOTE COMPLETO','CX'],['5008','B',4]]]]),
 dir:workbook([['f_disponivel',[['Origem','Tipo Produto','Quantidade (Cxs)','Lote','Qtd. Direcionada (Cxs)','Saldo (Cxs)'],['CD - SP','5008-CAIXA (240)',10,'B',6,4]]],['f_direcionado_comercial',[['Origem','Tipo Produto','Quantidade','Lote'],['CD - SP','5008-CAIXA (240)',6,'B']]]]),
 pari:workbook([['1. Estoque',[['Tipo Produto','Lote','Quantidade'],['5008-CAIXA (240)','B',720]]]])};
cache.set('conferencia-paripassu-lotes-v1',JSON.stringify([{sku:'1',lote:'L90.01.01.12.26'},{sku:'2',lote:'L90.01.01.12.26'},{sku:'3',lote:'L90.02.01.12.26',manual:true}]));
cache.set('conferencia-paripassu-aviarios-v1',JSON.stringify([{base:'L90',aviario:'03'}]));
await import('./app.mjs');
test('Ao abrir, memória antiga vira pares sem SKU ou data e preserva cadastro anterior',()=>{
 assert.equal(cache.has('conferencia-paripassu-lotes-v1'),false);
 assert.deepEqual(JSON.parse(cache.get('conferencia-paripassu-aviarios-v1')),[{base:'L90',aviario:'03'},{base:'L90',aviario:'01'},{base:'L90',aviario:'02'}]);
 assert.equal($('listaAviarios').rows.length,3);
 assert.deepEqual($('listaAviarios').rows[0].cells.map(c=>c.textContent),['L90','01']);
});

async function conferir(ids,substituir={}){
 $('filtro').value='todos';
 for(const id of ['rom','dir','pari'])$(id).files=ids.includes(id)?[{name:id+'.xlsx',arrayBuffer:async()=>substituir[id]||arquivos[id]}]:[];
 await $('conferir').onclick();
 return $('linhas').rows[0].cells.map(c=>c.textContent);
}
test('Romaneio + PariPassu: falta 1, Direcionamento ausente não é erro',async()=>{
 const linha=await conferir(['rom','pari']);
 assert.equal($('painelFalhas').hidden,true);assert.equal($('qtdFalhas').textContent,'0');assert.deepEqual(linha.slice(2,9),['4','—','—','—','4','3','1']);assert.equal($('kMin').textContent,'1');
});
test('Direcionamento + PariPassu: falta 7, Romaneio ausente não é erro',async()=>{
 const linha=await conferir(['dir','pari']);
 assert.equal($('qtdFalhas').textContent,'0');assert.deepEqual(linha.slice(2,9),['—','6','10','6','10','3','7']);assert.equal($('kMin').textContent,'7');
});
test('Romaneio + Direcionamento: total 14 sem falsa falta, Excel deixa faltantes em branco',async()=>{
 const linha=await conferir(['rom','dir']);
 assert.deepEqual(linha.slice(2,9),['4','6','10','6','14','—','—']);assert.match(linha[9],/Não comparado/);assert.equal($('kMin').textContent,'—');assert.equal($('qtdFalhas').textContent,'0');
 $('exportar').onclick();const w=lib.read(exported,{type:'buffer'}),r=lib.utils.sheet_to_json(w.Sheets['Conferência'],{header:1,defval:null})[1];assert.equal(r[6],14);assert.equal(r[7],null);assert.equal(r[8],null);
});
test('Três planilhas: cálculo original preservado; falta 11',async()=>{
 const linha=await conferir(['rom','dir','pari']);assert.deepEqual(linha.slice(2,9),['4','6','10','6','14','3','11']);assert.equal($('kMin').textContent,'11');
});
test('Fonte não enviada não é falha mas erro verdadeiro no PariPassu continua localizado',async()=>{
 const p=workbook([['1. Estoque',[[],['Tipo Produto','Lote','Quantidade'],['4998-CAIXA (240)','',480],['5008-CAIXA (240)','B',720]]]]);
 const linha=await conferir(['rom','pari'],{pari:p});assert.equal(linha[8],'1');assert.equal($('qtdFalhas').textContent,'1');
 assert.deepEqual($('listaFalhas').rows[0].cells.slice(0,6).map(x=>x.textContent),['Estoque PariPassu','pari.xlsx','1. Estoque','3','4998','—']);
});
test('Uma planilha ainda não inicia a conferência',async()=>{
 await conferir(['rom']);assert.match($('status').textContent,/pelo menos duas/);assert.equal($('exportar').disabled,true);
});

test('Excel recupera lote completo em SKUs distintos e preserva memória',async()=>{
 const lote='L25.08.09.12.26',mascara='L25.XX.09.12.26';
 const dir=workbook([['f_disponivel',[['Origem','Tipo Produto','Quantidade (Cxs)','Lote','Qtd. Direcionada (Cxs)','Saldo (Cxs)'],['CD - SP','5002-CAIXA (240)',10,mascara,6,4],['CD - SP','5003-CAIXA (240)',5,mascara,0,5]]],['f_direcionado_comercial',[['Origem','Tipo Produto','Quantidade','Lote'],['CD - SP','5002-CAIXA (240)',6,mascara]]]]);
 const pari=workbook([['1. Estoque',[['Tipo Produto','Lote','Quantidade'],['5002-CAIXA (240)',lote,720]]]]);
 const linha=await conferir(['dir','pari'],{dir,pari});
 assert.equal(linha[1],lote);assert.deepEqual(linha.slice(2,9),['—','6','10','6','10','3','7']);assert.equal($('qtdFalhas').textContent,'0');
 assert.ok($('linhas').rows.some(r=>r.cells[0].textContent==='5003'&&r.cells[1].textContent===lote));
 $('exportar').onclick();const w=lib.read(exported,{type:'buffer'}),r=lib.utils.sheet_to_json(w.Sheets['Conferência'],{header:1});
 assert.equal(r[1][1],lote);assert.equal(r.length,3);assert.equal(lib.utils.sheet_to_json(w.Sheets['Lotes recuperados'],{header:1}).length,4);
 const linhaMemoria=await conferir(['rom','dir'],{dir});
 assert.equal($("qtdFalhas").textContent,'0');
 assert.equal(linhaMemoria[1],lote);
});
test('Aviso de atualização como no Soma SKU: somente versão superior e consulta sem cache',async()=>{
 const script=readFileSync(new URL('./update.js',import.meta.url),'utf8');
 const testar=async(version)=>{
  const notice={hidden:true},button={dataset:{}},meta={content:'1.0.2'};
  let consulta;
  runInNewContext(script,{location:{protocol:'https:'},document:{querySelector:()=>meta,getElementById:id=>id==='avisoAtualizacao'?notice:button,baseURI:'https://example.test/conferencia-paripassu/',hidden:false,addEventListener(){}},window:{addEventListener(){}},setInterval(){},Date,URL,fetch:async(url,options)=>{consulta={url,options};return {ok:true,json:async()=>({version})};}});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(consulta.options.cache,'no-store');assert.equal(consulta.url.pathname,'/conferencia-paripassu/version.json');
  return {notice,button};
 };
 assert.equal((await testar('1.0.2')).notice.hidden,true);
 const nova=await testar('1.0.3');assert.equal(nova.notice.hidden,false);assert.equal(nova.button.dataset.version,'1.0.3');
});

test('Conferência e Excel: estojo avulso não é caixa nem falha e caixas do mesmo SKU continuam válidas',async()=>{
 const rom=workbook([['Romaneio Total',[['SKU','LOTE COMPLETO','CX'],['5009','L23.07.07.12.26',3]]]]);
 const pari=workbook([['1. Estoque',[['Tipo Produto','Lote','Quantidade'],['5009-ESTOJO-JUMBO-10-UNIDADES','L23.07.07.12.26',22],['5001-ESTOJO-MEDIO-10-UNIDADES','L32.18.08.12.26',22],['5009-ESTOJO-JUMBO-10-UNIDADES (240)','L23.07.07.12.26',720]]]]);
 const linha=await conferir(['rom','pari'],{rom,pari});
 assert.equal($('qtdFalhas').textContent,'0');assert.equal($('painelFalhas').hidden,true);assert.equal(linha[7],'3');assert.equal(linha[8],'0');assert.equal(linha[9],'Conforme');assert.match($('avisos').textContent,/2 linhas de estojos avulsos/);
 $('exportar').onclick();const w=lib.read(exported,{type:'buffer'});assert.equal(w.Sheets['Falhas na importação'],undefined);
 const r=lib.utils.sheet_to_json(w.Sheets['Conferência'],{header:1});assert.equal(r[1][7],3);assert.equal(r[1][8],0);
});

test('Interface confirma candidato por linha, recalcula e exporta memória manual auditável',async()=>{
 const rom=workbook([['Romaneio Total',[['SKU','LOTE COMPLETO','CX'],['8001','L40.11.20.12.26',1],['8001','L40.12.20.12.26',2]]]]);
 const dir=workbook([['f_disponivel',[['Origem','Tipo Produto','Quantidade (Cxs)','Lote']]],['f_direcionado_comercial',[['Origem','Tipo Produto','Quantidade','Lote'],['CD - SP','8001-CAIXA (240)',3,'L40.XX.20.12.26']]]]);
 await conferir(['rom','dir'],{rom,dir});assert.equal($('qtdFalhas').textContent,'1');
 const [seletor,entrada,botao]=$('listaFalhas').rows[0].cells.at(-1).children;
 assert.deepEqual(seletor.children.map(x=>x.value),['','L40.11.20.12.26','L40.12.20.12.26']);
 entrada.value='L40.11.21.12.26';await botao.onclick();assert.equal($('qtdFalhas').textContent,'1');
 seletor.value='L40.12.20.12.26';seletor.onchange();await botao.onclick();assert.equal($('qtdFalhas').textContent,'0');
 assert.equal($('linhas').rows.find(x=>x.cells[1].textContent==='L40.12.20.12.26').cells[6].textContent,'3');
 $('exportar').onclick();const w=lib.read(exported,{type:'buffer'});assert.equal(lib.utils.sheet_to_json(w.Sheets['Lotes recuperados'],{header:1})[1][8],'Confirmação manual');
});
test('Cadastro local evita duplicatas e sugere aviários usando data atual',async()=>{
 const chave='conferencia-paripassu-lotes-v1',chaveA='conferencia-paripassu-aviarios-v1';
 const antes=JSON.parse(cache.get(chaveA)||'[]').length;
 const cadastrar=aviario=>{$('memBase').value='L41';$('memAviario').value=aviario;$('cadastrarAviario').onclick();};
 cadastrar('07');cadastrar('07');cadastrar('09');
 assert.equal(JSON.parse(cache.get(chaveA)).length,antes+2);
 assert.ok($('listaAviarios').rows.some(r=>r.cells[0].textContent==='L41'&&r.cells[1].textContent==='09'));
 $('buscaMemoria').value='L41.07';$('buscaMemoria').oninput();assert.equal($('listaAviarios').rows.length,1);
 $('buscaMemoria').value='';$('buscaMemoria').oninput();
 const dir=workbook([['f_disponivel',[['Origem','Tipo Produto','Quantidade (Cxs)','Lote']]],['f_direcionado_comercial',[['Origem','Tipo Produto','Quantidade','Lote'],['CD - SP','9101-CAIXA (240)',3,'L41.XX.21.12.26']]]]);
 await conferir(['rom','dir'],{dir});assert.equal($('qtdFalhas').textContent,'1');
 const [seletor,entrada,botao]=$('listaFalhas').rows[0].cells.at(-1).children;
 assert.deepEqual(new Set(seletor.children.map(x=>x.value)),new Set(['','L41.07.21.12.26','L41.09.21.12.26']));
 seletor.value='L41.07.21.12.26';seletor.onchange();await botao.onclick();
 assert.equal($('qtdFalhas').textContent,'0');
 $('exportar').onclick();const w=lib.read(exported,{type:'buffer'});
 assert.equal(lib.utils.sheet_to_json(w.Sheets['Lotes recuperados'],{header:1})[1][6],'L41.07.21.12.26');
 assert.equal(cache.has(chave),false);assert.ok(JSON.parse(cache.get(chaveA)).every(x=>Object.keys(x).sort().join(',')==='aviario,base'));
 cache.clear();
 const rom=workbook([['Romaneio Total',[['SKU','LOTE COMPLETO','CX'],['9101','L41.07.21.12.26',2]]]]);
 await conferir(['rom','dir'],{rom,dir});assert.equal($('qtdFalhas').textContent,'0');
 assert.deepEqual(JSON.parse(cache.get(chaveA)),[{base:'L41',aviario:'07'}]);assert.equal(cache.has(chave),false);
});
test('Migração com gravação bloqueada conserva chave antiga; reabertura recupera vínculos',async()=>{
 const chave='conferencia-paripassu-lotes-v1',chaveA='conferencia-paripassu-aviarios-v1';
 cache.clear();const velha=JSON.stringify([{sku:'42',lote:'L80.04.01.12.26'},{lote:'L80.04.02.12.26'}]);cache.set(chave,velha);cache.set(chaveA,JSON.stringify([{base:'L80',aviario:'06'}]));
 const salvar=localStorage.setItem;
 localStorage.setItem=()=>{throw Error('quota');};
 try{await import('./app.mjs?falha');assert.equal(cache.get(chave),velha);assert.match($('statusMemoria').textContent,/preservados/);assert.equal($('listaAviarios').rows.length,2);}
 finally{localStorage.setItem=salvar;}
 await import('./app.mjs?reabertura');assert.equal(cache.has(chave),false);
 assert.deepEqual(JSON.parse(cache.get(chaveA)),[{base:'L80',aviario:'06'},{base:'L80',aviario:'04'}]);
 await import('./app.mjs?novamente');assert.equal($('listaAviarios').rows.length,2);
});
test('HTML oferece apenas cadastro de base e aviário e carrega versão nova',()=>{
 const h=readFileSync(new URL('./index.html',import.meta.url),'utf8');
 assert.match(h,/id="memBase"/);assert.match(h,/id="memAviario"/);assert.doesNotMatch(h,/id="(?:memLote|cadastrarLote|listaMemoria)"/);
 assert.match(h,/name="app-version" content="1.0.10"/);assert.match(h,/app.mjs\?v=1.0.10/);
 assert.equal(JSON.parse(readFileSync(new URL('./version.json',import.meta.url),'utf8')).version,'1.0.10');
});
test('Atualizar agora recarrega na versão anunciada sem limpar memória local',()=>{
 const antes=JSON.stringify([...cache]);let url;globalThis.location={href:'https://example.test/conferencia-paripassu/?v=1.0.6',replace:v=>url=v};
 $('atualizar').dataset={version:'1.0.10'};$('atualizar').onclick();
 assert.equal(new URL(url).searchParams.get('v'),'1.0.10');assert.equal(JSON.stringify([...cache]),antes);
});

test('Novos vínculos documentais são avisados uma vez e respeitam cadastro local',async()=>{
 const w=workbook([["1. Estoque",[["Tipo Produto","Lote","Quantidade","Qtd. Caixas"],["5008-CAIXA (240)","L10025.08.09.12.26","",99],["5008-CAIXA (240)","L10025.08.09.12.26","",99]]]]);
 await conferir(["rom","pari"],{pari:w});
 assert.equal($("avisos").textContent.split("L10025.08").length-1,1);
 $("memBase").value="L10025";$("memAviario").value="08";$("cadastrarAviario").onclick();
 await conferir(["rom","pari"],{pari:w});
 assert.ok(!$("avisos").textContent.includes("L10025.08"));
});

test('Vínculo comprovado novo é informado uma vez e depois reconhecido sem aviso repetido',async()=>{
 const w=workbook([["1. Estoque",[["Tipo Produto","Lote","Quantidade","Qtd. Caixas"],["5008-CAIXA (240)","L10026.08.09.12.26",2160,99],["5008-CAIXA (240)","L10026.08.09.12.26",2160,99]]]]);
 await conferir(["rom","pari"],{pari:w});
 assert.equal($("avisos").textContent.split("L10026.08").length-1,1);
 await conferir(["rom","pari"],{pari:w});
 assert.ok(!$("avisos").textContent.includes("L10026.08"));
});

test('Excel: fonte com outra data identifica o vínculo, mas não transfere saldo entre datas',async()=>{
 const lote="L10027.08.09.12.26",mascara="L10027.XX.09.12.26",jlFonteOutraData="L10027.08.01.12.26";
 const dir=workbook([['f_disponivel',[['Origem','Tipo Produto','Quantidade (Cxs)','Lote','Qtd. Direcionada (Cxs)','Saldo (Cxs)'],['CD - SP','5002-CAIXA (240)',10,mascara,6,4],['CD - SP','5003-CAIXA (240)',5,mascara,0,5]]],['f_direcionado_comercial',[['Origem','Tipo Produto','Quantidade','Lote'],['CD - SP','5002-CAIXA (240)',6,mascara]]]]);
 const pari=workbook([['1. Estoque',[['Tipo Produto','Lote','Quantidade'],['5002-CAIXA (240)',jlFonteOutraData,720]]]]);
 const jlPlanilhaCompleta=workbook([['f_disponivel',[['Origem','Tipo Produto','Quantidade (Cxs)','Lote','Qtd. Direcionada (Cxs)','Saldo (Cxs)'],['CD - SP','5002-CAIXA (240)',10,lote,6,4],['CD - SP','5003-CAIXA (240)',5,lote,0,5]]],['f_direcionado_comercial',[['Origem','Tipo Produto','Quantidade','Lote'],['CD - SP','5002-CAIXA (240)',6,lote]]]]);
 await conferir(['dir','pari'],{dir,pari});
 assert.equal($("qtdFalhas").textContent,'0');
 const masked=$("linhas").rows.map(r=>r.cells.map(c=>c.textContent));
 assert.ok(masked.some(r=>r.includes(lote)));
 assert.ok(!masked.some(r=>r.includes(jlFonteOutraData)));
 await conferir(['dir','pari'],{dir:jlPlanilhaCompleta,pari});
 const explicit=$("linhas").rows.map(r=>r.cells.map(c=>c.textContent));
 assert.deepEqual(masked,explicit);
});
