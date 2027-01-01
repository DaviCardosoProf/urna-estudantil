import { ballot, type Rules, type Slate } from './preparation';
import { it, expect } from 'vitest';
import { ballotGroups, choiceLabel, numberSlates, type Choice } from './voting';

it.each([2, 3, 4, 5])(
  'numera %i chapas sem contar branco e nulo e preserva a identidade na revisão',
  (size) => {
    const slates: Choice[] = Array.from({ length: size }, (_, i) => ({
      kind: 'slate',
      id: 'c' + i,
      label: 'Chapa ' + i,
    }));
    const options: Choice[] = [
      slates[0],
      { id: 'b', kind: 'blank', label: 'Em branco' },
      { id: 'n', kind: 'null', label: 'Nulo' },
      ...slates.slice(1),
    ];
    const result = numberSlates(options);
    expect(result.map((c) => c.id)).toEqual(options.map((c) => c.id));
    expect(result.filter((c) => c.kind === 'slate').map((c) => c.number)).toEqual(
      slates.map((_, i) => i + 1),
    );
    const grid = ballotGroups(result);
    expect(grid.approval).toBeUndefined();
    expect(grid.columns).toBe(size === 2 || size === 4 ? 2 : 3);
    expect(grid.entries.map((c) => c.id)).toEqual(slates.map((c) => c.id));
    expect(grid.extras.map((c) => c.id)).toEqual(['b', 'n']);
    expect(result[1].number).toBeUndefined();
    expect(result[2].number).toBeUndefined();
  },
);
it('respeita a numeração e o emblema da escola', () => {
  const original: Choice = { kind: 'slate', id: 'a', number: 17, label: 'Voz', avatar: 'icon:7' };
  expect(numberSlates([original])[0]).toEqual(original);
});

const rules: Rules = { victory: 'absolute', tie: 'vote', single: 'approval' };
const slate: Slate = { id: 'a', name: '17 · Nossa voz', approved: true, avatar: 'icon:4', number: 17 };
it('a prévia preserva o nome e o emblema e não inclui candidaturas pendentes', () => {
  const options = ballot(
    [
      slate,
      { ...slate, id: 'b', number: 2, name: 'Nascer' },
      { ...slate, id: 'c', number: 5, approved: false },
    ],
    rules,
  );
  expect(options.map(choiceLabel)).toEqual(['Nascer', '17 · Nossa voz', 'Em branco', 'Nulo']);
  expect(options[1]).toMatchObject({ kind: 'slate', number: 17, avatar: 'icon:4' });
  expect(options.map((c) => c.id)).toEqual(['slate-2', 'slate-17', 'blank', 'null']);
  expect(choiceLabel({ ...options[1], label: '2027 · Nossa voz' })).toBe('2027 · Nossa voz');
});
it('na prévia da aprovação, as duas respostas se referem à mesma chapa', () => {
  const options = ballot([slate], rules);
  expect(ballotGroups(options).approval).toBe(options[0]);
  expect(ballotGroups(options).columns).toBe(2);
  expect(ballotGroups(ballot([slate], { ...rules, single: 'direct' })).columns).toBe(1);
  expect(options.map((c) => c.kind)).toEqual(['approve', 'reject', 'blank', 'null']);
  expect(options.map(choiceLabel)).toEqual(['Aprovo', 'Rejeito', 'Em branco', 'Nulo']);
  for (const item of options.slice(0, 2))
    expect(item).toMatchObject({ avatar: slate.avatar, number: 17 });
  expect(ballot([slate], { ...rules, single: 'direct' }).map(choiceLabel)).toEqual([
    '17 · Nossa voz',
    'Em branco',
    'Nulo',
  ]);
});

it('não inventa opções nem descarta candidaturas em turnos com mais de cinco chapas', () => {
  const options: Choice[] = Array.from({ length: 7 }, (_, i) => ({
    id: String(i),
    kind: 'slate',
    number: i + 1,
    label: 'Opção ' + i,
  }));
  const grid = ballotGroups(options);
  expect(grid.entries).toEqual(options);
  expect(grid.columns).toBe(3);
  expect(grid.extras).toEqual([]);
});
