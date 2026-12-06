import type { RunRecord } from '../model/types';

const KEY = 'jdk062-bead-works-v1';
const MAX_WORKS = 8;

/** 读取已保存的微珠作品（含轨迹与受力结果） */
export function readBeadWorks(): RunRecord[] {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? '[]') as RunRecord[];
    if (!Array.isArray(value)) return [];
    return value.filter((w) => w?.samples?.length && w?.supportId).slice(0, MAX_WORKS);
  } catch {
    return [];
  }
}

export function writeBeadWorks(works: RunRecord[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(works.slice(0, MAX_WORKS)));
  } catch {
    // 存储空间不足时由调用方提示下载 JSON
    throw new Error('localStorage 空间不足');
  }
}

export function addBeadWork(work: RunRecord, existing: RunRecord[]): RunRecord[] {
  const next = [work, ...existing.filter((w) => w.id !== work.id)].slice(0, MAX_WORKS);
  writeBeadWorks(next);
  return next;
}

export function removeBeadWork(id: string, existing: RunRecord[]): RunRecord[] {
  const next = existing.filter((w) => w.id !== id);
  writeBeadWorks(next);
  return next;
}
