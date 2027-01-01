import type { Election } from './access';

export const schoolSections = {
  geral: 'Visão geral',
  estudantes: 'Estudantes',
  eleicoes: 'Eleições',
  historico: 'Histórico',
  configuracoes: 'Configurações',
};
export const electionSections = {
  eleitores: 'Eleitores',
  chapas: 'Chapas',
  regras: 'Regras da eleição',
  urnas: 'Urnas',
  turnos: 'Turnos',
  participacao: 'Participação',
  apuracao: 'Apuração',
  relatorios: 'Relatórios',
};
export type Section = keyof typeof schoolSections | keyof typeof electionSections;
export type Edition = Election & { paused?: boolean; legacy?: boolean };
export const sections = { ...schoolSections, ...electionSections };

export function prioritize(elections: Election[]) {
  const current = elections.filter((e) => e.phase !== 'archived');
  const rank = (e: Election) =>
    e.phase === 'open' ? 0 : e.finished ? 3 : e.phase === 'closed' ? 1 : 2;
  const first = Math.min(...current.map(rank));
  const options = current.filter((e) => rank(e) === first);
  return options.length === 1 ? options[0] : null;
}
export function phaseLabel(e: Edition) {
  if (e.phase === 'archived') return 'Arquivada';
  if (e.finished) return 'Concluída';
  if (e.phase === 'open') return e.paused ? 'Pausada' : 'Em votação';
  return e.phase === 'draft' ? 'Rascunho' : 'Encerrada';
}

export function schoolPage(school: string, section: Section, edition?: string) {
  const url = new URLSearchParams({ escola: school });
  if (section !== 'geral') url.set('secao', section);
  if (edition) url.set('eleicao', edition);
  return '/painel?' + url;
}
export function workspace(school: string, e: Election) {
  return '/painel/' + school + '/' + e.id + (e.phase === 'draft' ? '' : '/votacao');
}

export function destination(school: string, e: Edition | null, section: Section) {
  if (section === 'regras' && e?.phase !== 'draft') return schoolPage(school, 'configuracoes', e?.id);
  if (section === 'geral') return schoolPage(school, 'geral');
  if (section === 'estudantes')
    return '/painel/' + school + '/estudantes' + (e ? '?eleicao=' + e.id : '');
  if (!e || Object.hasOwn(schoolSections, section) || section === 'relatorios')
    return schoolPage(school, section, e?.id);
  if ((e.finished || e.phase === 'archived') && (section === 'participacao' || section === 'eleitores'))
    return schoolPage(school, 'relatorios', e.id) + '&lista=1';
  const path = workspace(school, e);
  if (section === 'turnos' && e.phase !== 'draft') return path;
  if (e.phase === 'draft' && (section === 'participacao' || section === 'apuracao'))
    return schoolPage(school, section, e.id);
  if (e.legacy && (section === 'eleitores' || section === 'participacao'))
    return schoolPage(school, section, e.id);
  return path + '?secao=' + section;
}
export function activeSection(path: string, key: string | null): Section {
  if (path.endsWith('/estudantes')) return 'estudantes';
  if (key && Object.hasOwn(sections, key)) return key as Section;
  if (path.endsWith('/votacao') || /^\/painel\/[^/]+\/[^/]+$/.test(path)) return 'turnos';
  return 'geral';
}
