import { inspectSheet, extractSheet, type Table } from './sheet';
import type { Columns, Format } from './columns';
type Input = { file: File; formats: Format[] } | { columns: Columns; classroom: string };
let current: Table | undefined;
self.onmessage = async ({ data }: MessageEvent<Input>) => {
  try {
    if ('file' in data) {
      current = await inspectSheet(data.file.name, await data.file.arrayBuffer(), data.formats);
      self.postMessage({ info: current.info });
    } else if (current) {
      self.postMessage(extractSheet(current, data.columns, data.classroom));
    }
  } catch (e) {
    self.postMessage({ message: e instanceof Error ? e.message : 'Não foi possível ler a planilha.' });
  }
};
