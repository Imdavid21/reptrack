import { useId, type InputHTMLAttributes, type ReactNode } from 'react';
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
