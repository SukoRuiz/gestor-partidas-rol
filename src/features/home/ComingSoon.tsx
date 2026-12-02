import { Empty } from '@/ui/bits';

export function ComingSoon({ title, phase }: { title: string; phase: string }) {
  return (
    <div class="panel">
      <Empty icon="campaigns" title={`${title}: próximamente`}>
        Esta sección llega en la {phase} (ver el plan en docs/06-fases.md).
      </Empty>
    </div>
  );
}
