import type { WorldId } from '../contracts.ts';
const paths: Record<WorldId,string> = {
  bits:'M3 6h18M3 18h18M7 3v6m10 6v6M10 12h4',
  logic:'M2 8h5m-5 8h5M7 5h4a7 7 0 0 1 0 14H7zM18 12h4',
  cpu:'M5 5h14v14H5zM9 9h6v6H9zM8 2v3m8-3v3M8 19v3m8-3v3M2 8h3m-3 8h3M19 8h3m-3 8h3',
  compiler:'M7 6l-5 6 5 6m10-12 5 6-5 6M14 3l-4 18',
  os:'M12 2a10 10 0 1 1-10 10m10-6v6l4 3M3 3l5 5M3 8h5V3',
  algo:'M5 19V9m5 10V3m5 16v-6m5 6V6',
  ai:'M4 6l8 6-8 6m16-12-8 6 8 6M12 3v18M2 4h4v4H2zm16 12h4v4h-4zM2 16h4v4H2zM18 4h4v4h-4z',
  theory:'M2 8h20v9H2zM7 8v9m10-9v9M9 3h6l-3 5zM10 21h4',
};
export function WorldIcon({ id }: { id:WorldId }) {
  return <svg aria-hidden viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6"><path d={paths[id]} /></svg>;
}
