import type { Work } from '../../../shared/types';
const key='jdk062-works-v1';
export function readWorks():Work[] {
  try {
    const value=JSON.parse(localStorage.getItem(key)??'[]') as Work[];
    return Array.isArray(value)?value.filter(w=>w.surface?.vertices?.length&&w.frames?.length===2).slice(0,8):[];
  } catch {return [];}
}
export function writeWorks(works:Work[]) {localStorage.setItem(key,JSON.stringify(works));}
