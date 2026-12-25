import { useNavigate } from 'react-router-dom';
import { Settings2 } from 'lucide-react';
import { BodyProgress } from '@/components/avatar/BodyProgress';
import { MainLayout } from '@/components/layout/MainLayout';

export default function Dataroom() {
  const navigate = useNavigate();
  return (
    <MainLayout wide>
      <div className="mx-auto w-full max-w-[1100px] pb-12">
        <header className="mb-3 flex items-center justify-between gap-3">
          <h1 className="type-page-title">Dataroom</h1>
          <button type="button" onClick={() => navigate('/app/settings')} aria-label="Open settings" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"><Settings2 className="h-5 w-5" /></button>
        </header>
        <BodyProgress />
      </div>
    </MainLayout>
  );
}
