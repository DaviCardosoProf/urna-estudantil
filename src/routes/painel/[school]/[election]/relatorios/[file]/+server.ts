import { error } from '@sveltejs/kit';
import { asUser } from '../../../../../../lib/server/db';
import { identifier } from '../../../../../../lib/server/validation';
import {
  reportRounds,
  rollForReport,
  confirmedResult,
  exportPresence,
} from '../../../../../../lib/server/reports';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params, url }) => {
  if (!locals.user) error(401);
  const school = identifier(params.school),
    election = identifier(params.election);
  const file = params.file;
  if (file !== 'resultado.pdf' && file !== 'participacao.csv' && file !== 'presencas.csv') error(404);
  const pdf = file === 'resultado.pdf';
  let contents: string | Uint8Array<ArrayBuffer>, filename: string;
  if (pdf) {
    if (url.searchParams.has('turno')) error(400, 'O resultado inclui todos os turnos.');
    const report = await asUser(locals.user, (q) => confirmedResult(q, school, election));
    const { resultPdf } = await import('../../../../../../lib/server/resultPdf');
    contents = new Uint8Array(await resultPdf(report));
    filename = 'resultado-' + report.year + '-' + election.slice(0, 8) + '.pdf';
  } else {
    const id = identifier(url.searchParams.get('turno'));
    const { round, rows } = await asUser(locals.user, async (q) => {
      const r = (await reportRounds(q, school, election)).find((r) => r.id === id);
      if (!r) error(404, 'Turno indisponível.');
      return { round: r, rows: await rollForReport(q, school, election, r) };
    });
    contents = exportPresence(file, round, rows);
    filename = file.replace(
      '.csv',
      '-' +
        election.slice(0, 8) +
        '-rodada-' +
        round.number +
        (round.confirmed ? '' : '-provisoria') +
        '.csv',
    );
  }
  return new Response(contents, {
    headers: {
      'Content-Type': pdf ? 'application/pdf' : 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="' + filename + '"',
    },
  });
};
