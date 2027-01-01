import type { Entry } from './students';
import type { Results, Decision, RoundMode } from './results';
export type Station = Results & {
  school: string;
  id: string;
  title: string;
  name: string;
  phase: 'draft' | 'open' | 'paused' | 'closed' | 'archived';
  revision: number;
  round?: string;
  number?: number;
  attendanceOpen: boolean;
  ready?: {
    version: string;
    eligible: number;
    missing: number;
    approved: number;
    pending: number;
    devices: number;
    occupied: boolean;
  };
  terminals?: { id: string; label: string; enabled: boolean; online: boolean }[];
  totals?: { eligible: number; received: number; present: number };
  options?: string[];
  scores?: { label: string; kind: string; votes: number }[];
};
export type RollRow = Entry & { id: string; present: boolean; revision: number };
export type Control =
  | Decision
  | { action: 'pair'; code: string; label: string }
  | { action: 'block'; device: string }
  | { action: 'open'; revision: number; version: string }
  | { action: 'pause' | 'resume' | 'close'; revision: number; round: string };
export type Terminal =
  | { state: 'new'; code: string; expires: number }
  | { state: 'blocked' }
  | {
      state: 'draft' | 'open' | 'paused' | 'closed' | 'full';
      school: string;
      election: string;
      round: string | null;
      number: number;
      mode?: RoundMode;
      revision: number;
      name: string;
      title: string;
      device: string;
      question: string | null;
      wait: number;
    };
export function pending(r: NonNullable<Station['ready']>) {
  if (!r.approved || r.pending) return 'Aprove as chapas pendentes.';
  if (!r.eligible || r.missing) return 'Revise a lista de eleitores.';
  if (!r.devices) return 'Autorize pelo menos uma urna.';
  if (r.occupied) return 'Já há outra votação aberta ou pausada nesta escola.';
  return '';
}
export function participationLabel(percent: number) {
  if (percent > 0 && percent < 0.1) return '<0,1%';
  if (percent > 99.9 && percent < 100) return '>99,9%';
  return percent.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%';
}
export const codeFormat = (code: string) => code.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
export const pairingData = (code: string) => 'URNA1:' + code;
export const readPairingCode = (data: string) => /^URNA1:([A-Z2-9]{8})$/.exec(data)?.[1];
export const deviceUrl = (s: Station) => '/painel/' + s.school + '/' + s.id + '/votacao';
export async function fetchStation(s: Station, action?: Control, section = ''): Promise<Station> {
  const detail = !action && (section === 'apuracao' || section === 'chapas') ? '?secao=' + section : '';
  const response = await fetch(deviceUrl(s) + '/dados' + detail, {
    method: action ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json' },
    body: action ? JSON.stringify(action) : undefined,
    signal: AbortSignal.timeout(10000),
    cache: 'no-store',
  });
  const result = await response.json();
  if (!response.ok)
    throw Object.assign(Error(result.message ?? 'Confira seu acesso à eleição.'), {
      status: response.status,
    });
  return result;
}
