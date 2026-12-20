import { parseBufferToTable } from '../engine/parsers';
import type { RawTableData } from '../types/electrochem';

interface ParseRequest {
  id: number;
  buffer: ArrayBuffer;
  fileName: string;
  targetSheet?: string;
  forcedHeaderPos?: number;
}

type ParseResponse =
  | { id: number; ok: true; table: RawTableData }
  | { id: number; ok: false; error: string };

self.onmessage = (event: MessageEvent<ParseRequest>) => {
  const { id, buffer, fileName, targetSheet, forcedHeaderPos } = event.data;
  try {
    const table = parseBufferToTable(buffer, fileName, targetSheet, forcedHeaderPos);
    const resp: ParseResponse = { id, ok: true, table };
    self.postMessage(resp);
  } catch (err) {
    const resp: ParseResponse = {
      id,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
    self.postMessage(resp);
  }
};
