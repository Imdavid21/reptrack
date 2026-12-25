import { Box } from '@mui/material';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Ruler, SlidersHorizontal } from 'lucide-react';
import { MainLayout } from '@/components/layout/MainLayout';
import { ResumeSessionCard } from '@/components/dashboard/ResumeSessionCard';
import { TodaySnapshot } from '@/components/dashboard/TodaySnapshot';
import { MeasurementsSheet } from '@/components/health/MeasurementsSheet';
import { LogDateProvider, useLogDate } from '@/contexts/LogDateContext';
import { DashboardDateBar } from '@/components/dashboard/DashboardDateBar';

const ICON_BUTTON = 'h-11 w-11 rounded-full border border-border flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors';

function MeasureButton() {
  const { dateStr } = useLogDate(); const [open, setOpen] = useState(false);
  return <><button onClick={() => setOpen(true)} aria-label="Log body measurements" className={ICON_BUTTON}><Ruler className="h-5 w-5" /></button><MeasurementsSheet open={open} onOpenChange={setOpen} date={dateStr} /></>;
}

export default function Dashboard() {
  const navigate = useNavigate();
  return <MainLayout><LogDateProvider><Box sx={{ maxWidth: 680, mx: 'auto', display: 'grid', gap: 2.5, pb: 5 }}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}><DashboardDateBar /><Box sx={{ display: 'flex', gap: 1 }}><MeasureButton /><button onClick={() => navigate('/app/settings')} aria-label="Open settings" className={ICON_BUTTON}><SlidersHorizontal className="h-5 w-5" /></button></Box></Box>
    <h1 className="sr-only">Dashboard</h1>
    <ResumeSessionCard />
    <TodaySnapshot />
  </Box></LogDateProvider></MainLayout>;
}
