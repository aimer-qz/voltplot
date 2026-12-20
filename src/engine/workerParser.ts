import type { RawTableData } from '../types/electrochem';
import { parseUploadedFile } from './parsers';

type ParseResponse =
  | { id: number; ok: true; table: RawTableData }
  | { id: number; ok: false; error: string };

let reqCounter = 0;

/**
 * 在 Web Worker 后台线程解析大文件（避免 XLSX / 十万行 CSV 阻塞主线程 UI）。
 * 若环境不支持 Worker 或运行异常，自动平滑回退到主线程解析。
 */
export async function parseFileInWorker(
  file: File,
  targetSheet?: string,
  forcedHeaderPos?: number
): Promise<RawTableData> {
  if (typeof Worker === 'undefined') {
    return parseUploadedFile(file, targetSheet, forcedHeaderPos);
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    return parseUploadedFile(file, targetSheet, forcedHeaderPos);
  }

  return new Promise<RawTableData>((resolve, reject) => {
    let worker: Worker | null = null;
    let settled = false;
    const id = ++reqCounter;

    const fallback = async () => {
      if (settled) return;
      settled = true;
      if (worker) {
        worker.terminate();
        worker = null;
      }
      try {
        resolve(await parseUploadedFile(file, targetSheet, forcedHeaderPos));
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
      }
    };

    const timer = setTimeout(() => {
      void fallback();
    }, 30000);

    try {
      worker = new Worker(new URL('../workers/parseWorker.ts', import.meta.url), {
        type: 'module',
      });
    } catch {
      clearTimeout(timer);
      void fallback();
      return;
    }

    worker.onmessage = (event: MessageEvent<ParseResponse>) => {
      if (settled || event.data.id !== id) return;
      clearTimeout(timer);
      settled = true;
      worker?.terminate();
      worker = null;

      if (event.data.ok) {
        const table = event.data.table;
        table.rawFile = file;
        resolve(table);
      } else {
        // Worker 已明确返回解析错误，避免主线程再次卡死，直接 reject
        reject(new Error(event.data.error || '文件解析失败'));
      }
    };

    worker.onerror = () => {
      clearTimeout(timer);
      void fallback();
    };

    // 使用 Transferable 零拷贝传递字节流
    worker.postMessage({ id, buffer, fileName: file.name, targetSheet, forcedHeaderPos }, [buffer]);
  });
}
