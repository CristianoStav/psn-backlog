import type { GameStatus } from '@psn-backlog/shared';
import { STATUS } from '@/lib/api';

export function StatusPill({ status, manual }: { status: GameStatus; manual?: boolean }) {
  const s = STATUS[status];
  return (
    <span className="pill" style={{ ['--c' as string]: s.color }}>
      <i />
      {s.label}
      {manual ? ' · manual' : ''}
    </span>
  );
}
