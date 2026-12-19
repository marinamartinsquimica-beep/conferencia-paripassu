import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extrairRomaneio,extrairDirecionado,extrairCD,extrairParipassu,comparar} from './motor.mjs';
const r=(sku,lote,saldo)=>({sku,lote,saldo});
const d=(sku,lote,saldo,origem='CD - SP')=>({...r(sku,lote,saldo),origem});
const c=(sku,lote,saldo,restante)=>({...r(sku,lote,saldo),restante});
test('leitura integrada: CD filtrado; conversão ovos/caixa; romaneio somado',()=>{
 const rom=extrairRomaneio([['DATA','SKU','LOTE COMPLETO','LOTE','CX'],['','5008','L1','L',4]]);
 const dir=extrairDirecionado([['Origem','Tipo Produto','Quantidade','Lote'],['CD - SP','5008-CAIXA (240)',6,'L1'],['FAZENDA','5008-CAIXA (240)',2,'L1'],['','','','']]);
 const cd=extrairCD([['Origem','Tipo Produto','Quantidade (Cxs)','Lote','Qtd. Direcionada (Cxs)','Saldo (Cxs)'],['CD - SP','5008-CAIXA (240)',10,'L1',6,4],['FAZENDA','5008-CAIXA (240)',50,'L1',0,50]]);
 const p=extrairParipassu([['Tipo Produto','Lote','Quantidade','Qtd. Caixas'],['5008-CAIXA (240)','L1',2160,99]]);
 const t=comparar(rom,dir,cd,p.itens)[0];
 assert.equal(t.esperado,16);assert.equal(t.sobreposicao,6);assert.equal(t.paripassu,9);assert.equal(t.falta,7);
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
 const x=comparar([], [d('1','A',5,'FAZENDA')], [c('1','A',8,8)], [r('1','A',6)])[0];assert.equal(x.falta,7);assert.equal(x.sobreposicao,0);
});
test('saldo fracionado PariPassu preservado; romaneio inválido bloqueado',()=>{
 const x=comparar([r('1','A',1)],[],[],[r('1','A',.5)])[0];assert.equal(x.falta,.5);assert.throws(()=>extrairRomaneio([['SKU','LOTE COMPLETO','CX'],['1','A','']]),/inválida/);
});
