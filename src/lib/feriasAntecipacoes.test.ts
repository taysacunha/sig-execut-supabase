import { describe, expect, it } from 'vitest';
import { diasGozoInterno, diasAntecipados, periodoEmFormacao, saldoComAntecipacoes, totalAntecipado } from './feriasAntecipacoes';
describe('Férias antecipadas internas', () => {
 it('gozo interno de 27 dias mantém as datas oficiais de 30 dias fora do saldo interno', () => expect(diasGozoInterno({quinzena1_inicio:'2027-01-01',quinzena1_fim:'2027-01-15',quinzena2_inicio:'2027-02-01',quinzena2_fim:'2027-02-15',gozo_diferente:true,gozo_quinzena1_inicio:'2027-01-01',gozo_quinzena1_fim:'2027-01-12'})).toBe(27));
 it('período único com 10 dias vendidos contabiliza 20 de gozo sem desconto duplo', () => expect(diasGozoInterno({quinzena1_inicio:'2027-01-01',quinzena1_fim:'2027-01-20',periodo_unico:true,dias_vendidos:10})).toBe(20));
 it('períodos de venda não são confundidos com gozo antecipado', () => expect(diasGozoInterno({quinzena1_inicio:'2027-01-01',quinzena1_fim:'2027-01-15',quinzena2_inicio:'2027-02-01',quinzena2_fim:'2027-02-15',dias_vendidos:10},[{tipo:'vender',data_inicio:'2027-01-01',data_fim:'2027-01-10'}])).toBe(20));
 it('um dia antecipado conta como um dia, incluindo início e fim', () => expect(diasAntecipados('2026-11-18', '2026-11-18')).toBe(1));
 it('período de três dias antecipados deixa 27 dos 30 dias de direito', () => expect(saldoComAntecipacoes(30, 0, 0, 0, diasAntecipados('2026-11-18','2026-11-20'))).toBe(27));
 it('dias antecipados não ficam disponíveis para vender ou gozar novamente', () => expect(saldoComAntecipacoes(30, 20, 7, 0, 3)).toBe(0));
 it('estorno não continua sendo abatido', () => expect(totalAntecipado([{colaborador_id:'a',periodo_inicio:'2026-01-01',dias:3,status:'ativo'},{colaborador_id:'a',periodo_inicio:'2026-01-01',dias:2,status:'estornado'}],'a','2026-01-01')).toBe(3));
 it('identifica período ainda em formação nas datas de gozo', () => expect(periodoEmFormacao('2025-02-10','2026-11-18')).toEqual({inicio:'2026-02-10',fim:'2027-02-10'}));
 it('não admite antecipar gozo antes da admissão', () => expect(periodoEmFormacao('2026-02-10','2026-02-09')).toBeNull());
 it('datas invertidas não produzem crédito nem débito', () => expect(diasAntecipados('2026-11-20','2026-11-18')).toBe(0));
});
