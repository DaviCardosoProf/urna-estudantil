import { describe, it, expect } from 'vitest';
import { activeSection, destination, phaseLabel, prioritize, type Edition } from './navigation';
import { participationLabel } from './polling';

const election = (id: string, phase: Edition['phase'], finished = false): Edition => ({
  id,
  title: 'Grêmio ' + id,
  year: Number(id),
  phase,
  finished,
});
const draft = election('2027', 'draft');
const paused = { ...election('2026', 'open'), paused: true };
const review = election('2025', 'closed');
const complete = election('2024', 'closed', true);
const archived = election('2023', 'archived', true);

describe('Navegação administrativa', () => {
  it('prioriza o turno pausado, a conferência, a preparação e depois a conclusão', () => {
    const list = [archived, complete, draft, review, paused];
    for (const next of [paused, review, draft, complete]) {
      expect(prioritize(list)).toBe(next);
      list.pop();
    }
    expect(prioritize(list)).toBeNull();
    expect(prioritize([])).toBeNull();
    expect(phaseLabel(paused)).toBe('Pausada');
  });
  it('mostra a lista se houver mais de uma opção com a mesma prioridade', () => {
    expect(prioritize([draft, election('2028', 'draft'), complete])).toBeNull();
    expect(prioritize([review, election('2023', 'closed'), draft])).toBeNull();
    expect(prioritize([draft, election('2028', 'draft'), review])).toBe(review);
  });
  it('mantém o rascunho nos atalhos e recupera a prioridade pela visão geral', () => {
    expect(destination('alpha', draft, 'estudantes')).toBe('/painel/alpha/estudantes?eleicao=2027');
    expect(destination('alpha', draft, 'chapas')).toBe('/painel/alpha/2027?secao=chapas');
    expect(destination('alpha', paused, 'participacao')).toBe(
      '/painel/alpha/2026/votacao?secao=participacao',
    );
    expect(destination('alpha', draft, 'historico')).toContain('eleicao=2027');
    expect(destination('alpha', draft, 'geral')).toBe('/painel?escola=alpha');
    expect(activeSection('/painel/alpha/2027', null)).toBe('turnos');
    expect(activeSection('/painel/alpha/2027', 'regras')).toBe('regras');
    expect(destination('alpha', draft, 'regras')).toBe('/painel/alpha/2027?secao=regras');
    expect(destination('alpha', paused, 'regras')).toContain('secao=configuracoes');
    expect(activeSection('/painel/alpha/2026/votacao', null)).toBe('turnos');
  });
  it('mantém a precisão da participação nas duas telas, inclusive nos extremos', () => {
    expect(participationLabel((30 * 100) / 48)).toBe('62,5%');
    expect(participationLabel(0)).toBe('0%');
    expect(participationLabel(0.03)).toBe('<0,1%');
    expect(participationLabel(99.99)).toBe('>99,9%');
    expect(participationLabel(100)).toBe('100%');
  });
});
