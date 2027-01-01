// Regenera o modelo Excel com os mesmos exemplos do CSV. Execute com npm run modelo.
import { readFileSync, writeFileSync } from 'node:fs';
import { read, write, utils } from '@e965/xlsx';

const book = read(readFileSync('static/modelo-estudantes.csv', 'utf8'), {
  type: 'string',
  FS: ';',
  raw: true,
});
const sheet = book.Sheets[book.SheetNames[0]];
book.SheetNames[0] = 'Estudantes';
book.Sheets = { Estudantes: sheet };
sheet['!cols'] = [{ wch: 40 }, { wch: 18 }, { wch: 24 }, { wch: 15 }];
sheet['!autofilter'] = { ref: 'A1:D4' };
for (let r = 1; r <= 5000; r++) {
  for (const c of [2, 3]) {
    const ref = utils.encode_cell({ r, c });
    const cell = (sheet[ref] ??= { t: 's', v: '' });
    cell.z = '@';
  }
}
sheet['!ref'] = 'A1:D5001';
writeFileSync(
  'static/modelo-estudantes.xlsx',
  write(book, { type: 'buffer', bookType: 'xlsx', compression: true }),
);
