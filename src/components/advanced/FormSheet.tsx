import { useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

interface FormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  /** A form with its own state, so it is empty again the next time. */
  children: ReactNode;
}

/** A short form that slides up from the bottom. */
export function FormSheet({ open, onOpenChange, title, description, children }: FormSheetProps) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      {/* A finger on the sheet pulls it shut, so the part inside scrolls. vaul needs its ::after to allow the pull on a scrolled page. */}
      <DrawerContent className="overflow-visible after:block">
        <div className="mx-auto w-full max-w-[560px] overflow-y-auto overscroll-contain px-5 pb-6">
          <DrawerHeader className="px-0 text-left">
            <DrawerTitle>{title}</DrawerTitle>
            <DrawerDescription className="text-pretty">{description}</DrawerDescription>
          </DrawerHeader>
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}

interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'id' | 'onChange'> {
  label: string;
  problem?: string;
  onChange: (text: string) => void;
}

export function TextField({ label, problem, onChange, className, ...input }: TextFieldProps) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">{label}</label>
      <Input id={id} autoComplete="off" onChange={event => onChange(event.target.value)} aria-invalid={Boolean(problem)} aria-describedby={problem && `${id}-problem`} className={cn('aria-[invalid=true]:border-destructive', className)} {...input} />
      {problem && <p id={`${id}-problem`} role="alert" className="mt-1 text-xs text-destructive">{problem}</p>}
    </div>
  );
}

export function SubmitButton({ isSaving, children }: { isSaving: boolean; children: string }) {
  return <Button type="submit" size="lg" className="w-full" disabled={isSaving}>{isSaving ? 'Saving' : children}</Button>;
}

interface EntryButtonsProps {
  /** "weight" */
  what: string;
  isSaving: boolean;
  /** Left out while there is nothing to remove. */
  onRemove?: () => void;
}

/** Saves the entry a form is about. Removing it stands beside that and cannot be undone, so it asks first. */
export function EntryButtons({ what, isSaving, onRemove }: EntryButtonsProps) {
  const [isAsking, setIsAsking] = useState(false);
  const question = useId();
  if (isAsking && onRemove) return (
    <div role="group" aria-labelledby={question}>
      <p id={question} className="mb-3 text-sm font-semibold">Remove this entry? This cannot be undone.</p>
      <div className="flex gap-3">
        <Button type="button" variant="outline" size="lg" autoFocus className="flex-1" disabled={isSaving} onClick={() => setIsAsking(false)}>Keep it</Button>
        <Button type="button" variant="destructive" size="lg" className="flex-1" disabled={isSaving} onClick={onRemove}>{isSaving ? 'Removing' : `Remove ${what}`}</Button>
      </div>
    </div>
  );
  return (
    <div className="flex gap-3">
      {onRemove && <Button type="button" variant="outline" size="lg" disabled={isSaving} onClick={() => setIsAsking(true)}>Remove {what}</Button>}
      <SubmitButton isSaving={isSaving}>{`Save ${what}`}</SubmitButton>
    </div>
  );
}
