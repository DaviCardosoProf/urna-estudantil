import { production } from '../../../lib/server/environment';
import type { RequestHandler } from './$types';

// Relógio comum para agendar o disparo. Não cria uma sessão nem consulta o eleitorado.
export const GET: RequestHandler = ({ url }) => {
  const demonstration = url.searchParams.get('p') === '4';
  return new Response(demonstration ? 'ok' : null, {
    status: demonstration ? 200 : 204,
    headers: {
      'X-Urna-Hora': String(Date.now()),
      'X-Urna-Servico': production() ? 'oficial' : 'local',
    },
  });
};
