import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extrairRomaneio,extrairDirecionado,extrairCD,extrairParipassu,comparar,reconciliarLotes,classificarFalhas,normalizarMemoriaLotes} from './motor.mjs';
const r=(sku,lote,saldo)=>({sku,lote,saldo});
const d=(sku,lote,saldo,origem='CD - SP')=>({...r(sku,lote,saldo),origem});
const c=(sku,lote,saldo,restante)=>({...r(sku,lote,saldo),restante});
test('leitura integrada: CD filtrado; conversão ovos/caixa; romaneio somado',()=>{
 const rom=extrairRomaneio([['DATA','SKU','LOTE COMPLETO','LOTE','CX'],['','5008','L1','L',4]]);
 const dir=extrairDirecionado([['Origem','Tipo Produto','Quantidade','Lote'],['CD - SP','5008-CAIXA (240)',6,'L1'],['FAZENDA','5008-CAIXA (240)',2,'L1'],['','','','']]);
 const cd=extrairCD([['Origem','Tipo Produto','Quantidade (Cxs)','Lote','Qtd. Direcionada (Cxs)','Saldo (Cxs)'],['CD - SP','5008-CAIXA (240)',10,'L1',6,4],['FAZENDA','5008-CAIXA (240)',50,'L1',0,50]]);
 const p=extrairParipassu([['Tipo Produto','Lote','Quantidade','Qtd. Caixas'],['5008-CAIXA (240)','L1',2160,99]]);
 const t=comparar(rom,dir,cd,p.itens)[0];
 assert.equal(t.esperado,14);assert.equal(t.sobreposicao,8);assert.equal(t.paripassu,9);assert.equal(t.falta,5);
});
test('CD e direcionado em comum contam uma vez; somente em uma origem soma',()=>{
 const arr=comparar([], [d('1','A',7),d('2','B',3),d('4','D',9)], [c('1','A',10,3),c('3','C',5,5),c('4','D',4,0)], []);
 assert.deepEqual(Object.fromEntries(arr.map(x=>[x.sku,x.esperado])),{'1':10,'2':3,'3':5,'4':9});
});
test('romaneio e disponível CD no mesmo lote são caixas fisicamente diferentes',()=>{
 const x=comparar([r('1','L1',8)],[d('1','L1',10)],[c('1','L1',10,0)],[r('1','L1',12)])[0];
 assert.equal(x.esperado,18);assert.equal(x.falta,6);
});
test('PariPassu excedente e SKU/lote exclusivo não geram falta',()=>{
 assert.equal(comparar([r('1','A',1)],[],[],[r('1','A',5),r('9','Z',4)])[0].falta,0);
});
test('SKU igual com lote diferente não utiliza saldo errado; lote completo normalizado',()=>{
 const x=comparar([r('1','L1',5),r('1','L1',2)],[],[],[r('1',' l1 ',6),r('1','L2',10)])[0];
 assert.equal(x.paripassu,6);assert.equal(x.falta,1);
});
test('Direcionado de outra origem não pode ser confundido com CD',()=>{
 const x=comparar([], [d('1','A',5,'FAZENDA')], [c('1','A',8,8)], [r('1','A',6)])[0];assert.equal(x.falta,2);assert.equal(x.sobreposicao,5);
});
test('saldo fracionado PariPassu preservado; romaneio inválido bloqueado',()=>{
 const x=comparar([r('1','A',1)],[],[],[r('1','A',.5)])[0];assert.equal(x.falta,.5);assert.throws(()=>extrairRomaneio([['SKU','LOTE COMPLETO','CX'],['1','A','']]),/inválida/);
});
test('PariPassu: lote ausente não impede linhas seguintes; informa Excel, SKU, quantidade e motivo',async()=>{
 const erros=[],p=extrairParipassu([[],['Tipo Produto','Lote','Quantidade'],['4998-CAIXA (240)','','480'],['5008-CAIXA (240)','L1',2160],['4998-CAIXA (240)','L2',240]],{onFalha:f=>erros.push(f)});
 assert.equal(erros.length,1);assert.equal(erros[0].linha,3);assert.equal(erros[0].sku,'4998');assert.equal(erros[0].quantidade,'480');assert.match(erros[0].motivo,/Lote ausente/);assert.equal(p.itens.length,2);
 const {classificarFalhas}=await import('./motor.mjs');const res=classificarFalhas(comparar([r('4998','L2',2),r('5008','L1',10)],[],[],p.itens),erros);
 assert.equal(res.find(x=>x.sku==='4998').revisar,true);assert.equal(res.find(x=>x.sku==='5008').revisar,false);assert.equal(res.find(x=>x.sku==='5008').falta,1);
});
test('Romaneio, Direcionado e CD toleram uma linha inválida e mantêm as linhas válidas',()=>{
 const erros=[],opts={onFalha:f=>erros.push(f)};
 const rom=extrairRomaneio([['SKU','LOTE COMPLETO','CX'],['1','A',''],['2','B',3]],opts);
 const dir=extrairDirecionado([['Origem','Tipo Produto','Quantidade','Lote'],['CD - SP','1-CAIXA (240)',1,''],['FAZENDA','2-CAIXA (240)',2,'B']],opts);
 const cd=extrairCD([['Origem','Tipo Produto','Quantidade (Cxs)','Lote','Qtd. Direcionada (Cxs)','Saldo (Cxs)'],['CD - SP','1-CAIXA (240)',8,'A',2,5],['CD - SP','2-CAIXA (240)',5,'B',0,5]],opts);
 assert.equal(erros.length,3);assert.ok(erros.every(e=>e.linha===2));assert.equal(comparar(rom,dir,cd,[])[0].esperado,8);
});
test("Regra revisada — CODIGO DE RASTREAMENTO — Mesmo identificador em registros distintos",()=>{const erros=[],result=extrairParipassu([["Tipo Produto","Lote","Quantidade","Código de Rastreamento"],["5008-CAIXA (240)","A",240,"R1"],["5008-CAIXA (240)","B",480,"R1"]],{onFalha:e=>erros.push(e)});assert.deepEqual({result,erros:erros.map(e=>{const x={...e};delete x["rastro"];return x;})},{"result":{"itens":[{"sku":"5008","lote":"A","postura":"","saldo":1,"ovos":240,"ovosPorCaixa":240,"linha":2},{"sku":"5008","lote":"B","postura":"","saldo":2,"ovos":480,"ovosPorCaixa":240,"linha":3}],"produtosNaoIdentificados":0,"divergenciasIdentificacao":[],"industriaisIgnorados":0,"estojosAvulsosIgnorados":0,"linhasValidas":2,"caixasFracionadas":0,"duplicadosIgnorados":0,"conflitosRastreabilidade":[]},"erros":[]});});
test("Regra revisada — CODIGO DE RASTREAMENTO — Mesmo identificador em registros iguais",()=>{const erros=[],result=extrairParipassu([["Tipo Produto","Lote","Quantidade","Código de Rastreamento"],["5008-CAIXA (240)","C",240,"R2"],["5008-CAIXA (240)","C",240,"R2"]],{onFalha:e=>erros.push(e)});assert.deepEqual({result,erros:erros.map(e=>{const x={...e};delete x["rastro"];return x;})},{"result":{"itens":[{"sku":"5008","lote":"C","postura":"","saldo":2,"ovos":480,"ovosPorCaixa":240,"linha":2}],"produtosNaoIdentificados":0,"divergenciasIdentificacao":[],"industriaisIgnorados":0,"estojosAvulsosIgnorados":0,"linhasValidas":2,"caixasFracionadas":0,"duplicadosIgnorados":0,"conflitosRastreabilidade":[]},"erros":[]});});
test("Regra revisada — CODIGO DE RASTREAMENTO — Conjunto original do teste",()=>{const erros=[],result=extrairParipassu([["Tipo Produto","Lote","Quantidade","Código de Rastreamento"],["5008-CAIXA (240)","A",240,"R1"],["5008-CAIXA (240)","B",480,"R1"],["5008-CAIXA (240)","C",240,"R2"],["5008-CAIXA (240)","C",240,"R2"]],{onFalha:e=>erros.push(e)});assert.deepEqual({result,erros:erros.map(e=>{const x={...e};delete x["rastro"];return x;})},{"result":{"itens":[{"sku":"5008","lote":"A","postura":"","saldo":1,"ovos":240,"ovosPorCaixa":240,"linha":2},{"sku":"5008","lote":"B","postura":"","saldo":2,"ovos":480,"ovosPorCaixa":240,"linha":3},{"sku":"5008","lote":"C","postura":"","saldo":2,"ovos":480,"ovosPorCaixa":240,"linha":4}],"produtosNaoIdentificados":0,"divergenciasIdentificacao":[],"industriaisIgnorados":0,"estojosAvulsosIgnorados":0,"linhasValidas":4,"caixasFracionadas":0,"duplicadosIgnorados":0,"conflitosRastreabilidade":[]},"erros":[]});});
test("Regra revisada — CODIGO DE RASTREAMENTO — Registro com quantidade inválida (proteção preservada)",()=>{const erros=[],result=extrairParipassu([["Tipo Produto","Lote","Quantidade","Código de Rastreamento"],["5008-CAIXA (240)","A",-1,"R1"],["5008-CAIXA (240)","B",480,"R1"]],{onFalha:e=>erros.push(e)});assert.deepEqual({result,erros:erros.map(e=>{const x={...e};delete x["rastro"];return x;})},{"result":{"itens":[{"sku":"5008","lote":"B","postura":"","saldo":2,"ovos":480,"ovosPorCaixa":240,"linha":3}],"produtosNaoIdentificados":0,"divergenciasIdentificacao":[],"industriaisIgnorados":0,"estojosAvulsosIgnorados":0,"linhasValidas":1,"caixasFracionadas":0,"duplicadosIgnorados":0,"conflitosRastreabilidade":[]},"erros":[{"linha":2,"sku":"5008","lote":"A","produto":"5008-CAIXA (240)","quantidade":-1,"unidade":"ovos","motivo":"Quantidade de ovos inválida."}]});});
test('Erros de capacidade e quantidade no PariPassu não bloqueiam as demais linhas',()=>{
 const erros=[],p=extrairParipassu([['Tipo Produto','Lote','Quantidade'],['10775-CAIXA (120)','A',240],['5008-CAIXA (240)','B','-1'],['8000-EMBALAGEM','C',120],['5008-CAIXA (240)','D',240]],{onFalha:f=>erros.push(f)});
 assert.equal(erros.length,3);assert.equal(p.itens.length,1);assert.equal(p.itens[0].lote,'D');
});

test('XX usa referência única de qualquer SKU e data antes da sobreposição CD',()=>{
 const completo='L25.08.09.12.26',mascara='L25.XX.09.12.26';
 const lotes=reconciliarLotes({rom:[r('5002',completo,4)],pari:[r('5002',completo,9),r('5003',completo,10),r('5002','L25.07.10.12.26',10)],dir:[d('5002',mascara,6)],cd:[c('5002',mascara,10,4)]});
 assert.equal(lotes.falhas.length,0);assert.equal(lotes.recuperados.length,2);
 const v=comparar(lotes.rom,lotes.dir,lotes.cd,lotes.pari)[0];
 assert.equal(v.lote,completo);assert.equal(v.sobreposicao,6);assert.equal(v.esperado,14);assert.equal(v.falta,5);
});
test('XX ambíguo não é presumido, lotes afetados ficam provisórios, outros conferidos',()=>{
 const a='L23.07.09.12.26',b='L23.08.09.12.26',rom=[r('5002',a,2),r('5002',b,3),r('4998','L1',4)];
 const v=reconciliarLotes({rom,dir:[{...d('5002','L23.XX.09.12.26',3),linha:10}]});
 assert.equal(v.dir.length,0);assert.equal(v.falhas[0].linha,10);assert.match(v.falhas[0].motivo,/L23.07.09.12.26.*L23.08.09.12.26/);
 const rows=classificarFalhas(comparar(v.rom,v.dir,v.cd,v.pari),v.falhas);
 assert.equal(rows.filter(x=>x.revisar).length,2);assert.equal(rows.find(x=>x.sku==='4998').revisar,false);
});

test('Regra revisada: recuperar somente sugestão única já cadastrada',()=>{
 const atual=reconciliarLotes({pari:[r('5002','L25.08.09.12.26',9)],dir:[d('5002','L26.07.09.12.26',5)]});
 assert.deepEqual(atual.memoria,[{base:'L25',aviario:'08'},{base:'L26',aviario:'07'}]);
 const a=reconciliarLotes({"memoria":[{"base":"L25","aviario":"08"},{"base":"L26","aviario":"07"}],"dir":[{"sku":"5002","lote":"L25.XX.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.XX.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.XX.10.12.26","saldo":5,"origem":"CD - SP"}]});
 assert.deepEqual(a.dir,[{"sku":"5002","lote":"L25.08.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.08.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.08.10.12.26","saldo":5,"origem":"CD - SP"}]);assert.deepEqual(a.falhas,[]);assert.deepEqual(a.memoria,[{"base":"L25","aviario":"08"},{"base":"L26","aviario":"07"}]);
});
test('Regra revisada: não criar vínculo a partir de memória vazia',()=>{
 const a=reconciliarLotes({"memoria":[],"dir":[{"sku":"5002","lote":"L25.XX.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.XX.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.XX.10.12.26","saldo":5,"origem":"CD - SP"}]});assert.deepEqual(a.dir,[]);assert.deepEqual(JSON.parse(JSON.stringify(a.falhas)),[{"id":"[\"Direcionado\",0,\"5002\",\"L25.XX.09.12.26\"]","fonte":"Direcionado","sku":"5002","lote":"L25.XX.09.12.26","origem":"CD - SP","quantidade":4,"unidade":"caixas","candidatos":[],"motivo":"Nenhum lote completo correspondente. Informe o lote conferido manualmente."},{"id":"[\"Direcionado\",1,\"5003\",\"L25.XX.09.12.26\"]","fonte":"Direcionado","sku":"5003","lote":"L25.XX.09.12.26","origem":"CD - SP","quantidade":7,"unidade":"caixas","candidatos":[],"motivo":"Nenhum lote completo correspondente. Informe o lote conferido manualmente."},{"id":"[\"Direcionado\",2,\"5002\",\"L25.XX.10.12.26\"]","fonte":"Direcionado","sku":"5002","lote":"L25.XX.10.12.26","origem":"CD - SP","quantidade":5,"unidade":"caixas","candidatos":[],"motivo":"Nenhum lote completo correspondente. Informe o lote conferido manualmente."}]);
});
test('Regra revisada: preservar confirmação manual como alternativa',()=>{
 const input={"memoria":[{"base":"L25","aviario":"08"},{"base":"L26","aviario":"07"}],"dir":[{"sku":"5002","lote":"L25.XX.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.XX.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.XX.10.12.26","saldo":5,"origem":"CD - SP"}]},before=[{"id":"[\"Direcionado\",0,\"5002\",\"L25.XX.09.12.26\"]","fonte":"Direcionado","sku":"5002","lote":"L25.XX.09.12.26","origem":"CD - SP","quantidade":4,"unidade":"caixas","candidatos":[{"lote":"L25.08.09.12.26","referencias":"Vínculo de aviário — L25.08"}],"motivo":"Lote a confirmar: L25.08.09.12.26. Conferir lote original."},{"id":"[\"Direcionado\",1,\"5003\",\"L25.XX.09.12.26\"]","fonte":"Direcionado","sku":"5003","lote":"L25.XX.09.12.26","origem":"CD - SP","quantidade":7,"unidade":"caixas","candidatos":[{"lote":"L25.08.09.12.26","referencias":"Vínculo de aviário — L25.08"}],"motivo":"Lote a confirmar: L25.08.09.12.26. Conferir lote original."},{"id":"[\"Direcionado\",2,\"5002\",\"L25.XX.10.12.26\"]","fonte":"Direcionado","sku":"5002","lote":"L25.XX.10.12.26","origem":"CD - SP","quantidade":5,"unidade":"caixas","candidatos":[{"lote":"L25.08.10.12.26","referencias":"Vínculo de aviário — L25.08"}],"motivo":"Lote a confirmar: L25.08.10.12.26. Conferir lote original."}];
 const choices=Object.fromEntries(before.map(x=>[x.id,x.candidatos[0].lote]));
 const a=reconciliarLotes({...input,confirmacoes:choices});assert.deepEqual(a.dir,[{"sku":"5002","lote":"L25.08.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.08.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.08.10.12.26","saldo":5,"origem":"CD - SP"}]);assert.deepEqual(a.falhas,[]);
});

test('Fonte comprovada autoriza normalização com sufixo divergente; identidade original preservada',()=>{
 const r=reconciliarLotes({"memoria":[],"dir":[{"sku":"5002","lote":"L25.XX.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.XX.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.XX.10.12.26","saldo":5,"origem":"CD - SP"}],"pari":[{"sku":"5002","lote":"L25.08.01.12.26","saldo":4,"origem":"CD - SP"}]});
 assert.deepEqual(r.dir,[{"sku":"5002","lote":"L25.08.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.08.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.08.10.12.26","saldo":5,"origem":"CD - SP"}]);assert.equal(r.falhas.length,0);
});
test('Referência integral sem volume normaliza identidade sem criar saldo da fonte',()=>{
 const r=reconciliarLotes({"memoria":[],"dir":[{"sku":"5002","lote":"L25.XX.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.XX.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.XX.10.12.26","saldo":5,"origem":"CD - SP"}],"jlRefsAutoridade":[{"lote":"L25.08.01.12.26"}]});assert.deepEqual(r.dir,[{"sku":"5002","lote":"L25.08.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.08.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.08.10.12.26","saldo":5,"origem":"CD - SP"}]);assert.equal(r.falhas.length,0);assert.equal(r.pari.length,0);
});
test('Conflito entre registro válido e referência documental não permite decidir',()=>{
 const r=reconciliarLotes({"memoria":[],"dir":[{"sku":"5002","lote":"L25.XX.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.XX.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.XX.10.12.26","saldo":5,"origem":"CD - SP"}],"pari":[{"sku":"5002","lote":"L25.08.01.12.26","saldo":4,"origem":"CD - SP"}],"jlRefsAutoridade":[{"lote":"L25.09.01.12.26"}]});assert.equal(r.dir.length,0);assert.equal(r.falhas.length,3);
});
test('Fonte não autorizada não substitui cadastro nem evidência',()=>{
 const r=reconciliarLotes({"memoria":[],"dir":[{"sku":"5002","lote":"L25.XX.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.XX.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.XX.10.12.26","saldo":5,"origem":"CD - SP"}],"rom":[{"sku":"5002","lote":"L25.08.01.12.26","saldo":4,"origem":"CD - SP"}]});assert.equal(r.dir.length,0);assert.equal(r.falhas.length,3);
});
test('Duas possibilidades da fonte comprovada não autorizam adivinhação',()=>{
 const r=reconciliarLotes({"memoria":[],"dir":[{"sku":"5002","lote":"L25.XX.09.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5003","lote":"L25.XX.09.12.26","saldo":7,"origem":"CD - SP"},{"sku":"5002","lote":"L25.XX.10.12.26","saldo":5,"origem":"CD - SP"}],"pari":[{"sku":"5002","lote":"L25.08.01.12.26","saldo":4,"origem":"CD - SP"},{"sku":"5002","lote":"L25.09.01.12.26","saldo":4,"origem":"CD - SP"}]});assert.equal(r.dir.length,0);assert.equal(r.falhas.length,3);
});


test('Estojos avulsos de 10 ovos não viram falhas nem caixas; embalagem fechada do mesmo SKU preservada',()=>{
 const erros=[],p=extrairParipassu([['Tipo Produto','Lote','Quantidade'],['5009-ESTOJO-JUMBO-10-UNIDADES','A',17],['5001-ESTOJO-MEDIO-10-UNIDADES','A',22],['5009-ESTOJO-JUMBO-10-UNIDADES (240)','A',720],['5001-ESTOJO MEDIO 10 UNIDADES (CAIXA 240 UN.)','A',480],['5009-ESTOJO-JUMBO-10-UNIDADES CAIXA','B',120],['5008-EMBALAGEM','C',120]],{onFalha:f=>erros.push(f)});
 assert.equal(p.estojosAvulsosIgnorados,2);assert.equal(erros.length,2);assert.deepEqual(erros.map(e=>e.linha),[6,7]);
 assert.deepEqual(p.itens.map(x=>[x.sku,x.saldo]),[['5009',3],['5001',2]]);
});

test('Referência Fazenda recupera CD sem somar saldo da Fazenda; aviário de outra data é só candidato',()=>{
 const referencias=[],cd=extrairCD([['Origem','Tipo Produto','Quantidade (Cxs)','Lote'],['FAZENDA','5002-CAIXA (240)',100,'L25.08.09.12.26'],['CD - SP','5002-CAIXA (240)',4,'L25.X.09.12.26']],{onReferencia:r=>referencias.push(r)});
 const a=reconciliarLotes({cd,referencias,dir:[d('5002','L25.XX.10.12.26',2)]});
 assert.equal(a.cd[0].lote,'L25.08.09.12.26');assert.equal(a.falhas.length,1);
 assert.equal(a.falhas[0].candidatos[0].lote,'L25.08.10.12.26');
 assert.equal(comparar(a.rom,a.dir,a.cd,a.pari)[0].esperado,4);
});
test('Mesmo lote em outro SKU recupera a máscara, sem transferir volumes entre SKUs',()=>{
 const entrada={rom:[r('9999','L25.08.09.12.26',1)],dir:[d('5002','L25.XX.09.12.26',3)]};
 const a=reconciliarLotes(entrada);assert.equal(a.falhas.length,0);assert.equal(a.dir[0].lote,'L25.08.09.12.26');
 assert.deepEqual(a.memoria,[{base:'L25',aviario:'08'}]);
 const comparacao=comparar(a.rom,a.dir,a.cd,a.pari);
 assert.deepEqual(Object.fromEntries(comparacao.map(x=>[x.sku,x.esperado])),{'5002':3,'9999':1});
});
test('Lotes distintos de outros SKUs geram ambiguidade; confirmação manual continua auditável',()=>{
 const entrada={rom:[r('9999','L25.08.09.12.26',1),r('8888','L25.09.09.12.26',1)],dir:[d('5002','L25.XX.09.12.26',3)]};
 const a=reconciliarLotes(entrada),f=a.falhas[0];assert.deepEqual(f.candidatos.map(c=>c.lote),['L25.08.09.12.26','L25.09.09.12.26']);
 const b=reconciliarLotes({...entrada,confirmacoes:{[f.id]:'L25.10.09.12.26'}});
 assert.equal(b.dir[0].lote,'L25.10.09.12.26');assert.equal(b.recuperados[0].referencias,'Confirmação manual');
 assert.ok(b.memoria.some(x=>x.base==='L25'&&x.aviario==='10'));
 assert.equal(reconciliarLotes({...entrada,memoria:b.memoria}).dir.length,0);
 assert.equal(reconciliarLotes({...entrada,confirmacoes:{[f.id]:'L25.09.10.12.26'}}).dir.length,0);
});
test('Migração remove SKU e data e preserva os vínculos confirmados',()=>{
 const antiga=[{sku:'1',lote:'L25.08.09.12.26',manual:true},{sku:'2',lote:'L25.08.09.12.26'},{sku:'3',lote:'L25.09.09.12.26',manual:true}];
 const nova=normalizarMemoriaLotes(antiga);
 assert.deepEqual(nova,[{base:'L25',aviario:'08'},{base:'L25',aviario:'09'}]);
 assert.deepEqual(normalizarMemoriaLotes(nova),nova);
});
test('PariPassu com duas linhas de lote mascarado conserva as quantidades separadas para confirmação',()=>{
 const p=extrairParipassu([['Tipo Produto','Lote','Quantidade'],['5002-CAIXA (240)','L25.XX.09.12.26',240],['5002-CAIXA (240)','L25.XX.09.12.26',480]]);
 assert.deepEqual(p.itens.map(x=>[x.linha,x.saldo]),[[2,1],[3,2]]);
 const a=reconciliarLotes({pari:p.itens});assert.equal(a.falhas.length,2);
 const b=reconciliarLotes({pari:p.itens,confirmacoes:{[a.falhas[0].id]:'L25.08.09.12.26',[a.falhas[1].id]:'L25.09.09.12.26'}});
 assert.deepEqual(b.pari.map(x=>[x.lote,x.saldo]),[['L25.08.09.12.26',1],['L25.09.09.12.26',2]]);
});
test('Vínculo de aviário manual sugere lote com mesma base e data, sem assumir saldo',()=>{
 const dir=[d('5002','L25.XX.10.12.26',2),d('5002','L29.XX.10.12.26',1)];
 const a=reconciliarLotes({dir,aviarios:[{base:'L25',aviario:'08'},{base:'L25',aviario:'09'}]});
 assert.equal(a.dir.length,0);
 assert.deepEqual(a.falhas[0].candidatos.map(c=>c.lote),['L25.08.10.12.26','L25.09.10.12.26']);
 assert.equal(a.falhas[1].candidatos.length,0);
 const b=reconciliarLotes({dir,aviarios:[{base:'L25',aviario:'08'}],confirmacoes:{[a.falhas[0].id]:'L25.08.10.12.26'}});
 assert.equal(b.dir[0].saldo,2);assert.equal(b.recuperados[0].referencias,'Confirmação manual');
 assert.deepEqual(b.memoria,[{base:'L25',aviario:'08'}]);
});

test('Migração combina datas e vínculos, preserva zeros e é idempotente',()=>{
 const a=normalizarMemoriaLotes([{base:'l25',aviario:'08'},{base:'L25',aviario:'07'}],[{sku:'9',lote:'L25.08.09.12.26'},{lote:'L25.08.10.12.26'},{lote:'L25.07.11.12.26',manual:true},{lote:'L25.XX.11.12.26'},{lote:'L25.99'}]);
 assert.deepEqual(a,[{base:'L25',aviario:'08'},{base:'L25',aviario:'07'}]);
 assert.deepEqual(normalizarMemoriaLotes(a,a),a);
 const v=reconciliarLotes({memoria:a,dir:[d('1','L25.XX.11.12.26',7),d('2','L25.XX.XX.12.26',11)]});
 assert.deepEqual(v.falhas[0].candidatos.map(x=>x.lote),['L25.08.11.12.26','L25.07.11.12.26']);
 assert.equal(v.falhas[1].candidatos.length,0);
});
test('Mesmo lote completo em SKUs diferentes mantém faltas separadas',()=>{
 const lote='L25.08.11.12.26';
 const a=comparar([r('1',lote,7),r('2',lote,11)],[],[],[r('1',lote,7),r('2',lote,8)]);
 assert.deepEqual(Object.fromEntries(a.map(x=>[x.sku,x.falta])),{'1':0,'2':3});
});

test("JL expectativa confirmada 4e9ad929351c1ed75d80 escala 1",()=>{const x=comparar(...[[], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 5, "origem": "JL-OUTRA-ORIGEM"}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 8}], []])[0];assert.equal(x["sobreposicao"],5);assert.equal(x["esperado"],8);});
test("JL expectativa confirmada aaafaefe783706d1b4fa escala 1",()=>{const x=comparar(...[[{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 4}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 6, "origem": "CD - SP"}, {"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 2, "origem": "JL-OUTRA-ORIGEM"}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 10}], []])[0];assert.equal(x["sobreposicao"],8);assert.equal(x["esperado"],14);});
test("JL expectativa confirmada 8af4fb3bda7adcb934da escala 1",()=>{const x=comparar(...[[{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 3}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 2, "origem": "JL-OUTRA-ORIGEM"}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 5}], []])[0];assert.equal(x["sobreposicao"],2);assert.equal(x["esperado"],8);});
test("JL expectativa confirmada 904a374be48de32187b9 escala 1",()=>{const x=comparar(...[[{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 2}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 2, "origem": "JL-OUTRA-ORIGEM"}], [], []])[0];assert.equal(x["sobreposicao"],2);assert.equal(x["esperado"],2);});
test("JL expectativa confirmada 4bdf3197c993d25c155a escala 1",()=>{const x=comparar(...[[{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 2}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 2, "origem": "JL-OUTRA-ORIGEM"}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 2}], []])[0];assert.equal(x["sobreposicao"],2);assert.equal(x["esperado"],4);});
test("JL expectativa confirmada 4e9ad929351c1ed75d80 escala 2",()=>{const x=comparar(...[[], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 10, "origem": "JL-OUTRA-ORIGEM"}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 16}], []])[0];assert.equal(x["sobreposicao"],10);assert.equal(x["esperado"],16);});
test("JL expectativa confirmada aaafaefe783706d1b4fa escala 2",()=>{const x=comparar(...[[{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 8}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 12, "origem": "CD - SP"}, {"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 4, "origem": "JL-OUTRA-ORIGEM"}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 20}], []])[0];assert.equal(x["sobreposicao"],16);assert.equal(x["esperado"],28);});
test("JL expectativa confirmada 8af4fb3bda7adcb934da escala 2",()=>{const x=comparar(...[[{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 6}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 4, "origem": "JL-OUTRA-ORIGEM"}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 10}], []])[0];assert.equal(x["sobreposicao"],4);assert.equal(x["esperado"],16);});
test("JL expectativa confirmada 904a374be48de32187b9 escala 2",()=>{const x=comparar(...[[{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 4}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 4, "origem": "JL-OUTRA-ORIGEM"}], [], []])[0];assert.equal(x["sobreposicao"],4);assert.equal(x["esperado"],4);});
test("JL expectativa confirmada 4bdf3197c993d25c155a escala 2",()=>{const x=comparar(...[[{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 4}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 4, "origem": "JL-OUTRA-ORIGEM"}], [{"sku": "JL-TESTE", "lote": "JL-TESTE", "saldo": 4}], []])[0];assert.equal(x["sobreposicao"],4);assert.equal(x["esperado"],8);});

test('Identidade documental completa permanece disponível, mesmo com quantidade inválida',()=>{
 const erros=[],refs=[];const r=extrairParipassu([["Tipo Produto","Lote","Quantidade","Qtd. Caixas"],["5008-CAIXA (240)","L25.08.09.12.26","",99]],{onFalha:e=>erros.push(e),onReferencia:e=>refs.push(e)});
 assert.deepEqual(refs,[{lote:"L25.08.09.12.26"}]);assert.equal(r.itens.length,0);assert.equal(erros.length,1);
});
