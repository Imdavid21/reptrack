/** Going back lands a person where they were: the same screen, scrolled to the same place, with the same rows open. */
import { useEffect, useLayoutEffect, useState } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

/** Both are held per entry of the browser's history, for as long as the app stays open. */
const states = new Map<string, unknown>();
const places = new Map<string, number>();

/** State that is still there when the person comes back to the page. The name has to be unique on the page. */
export function useKeptState<T>(name: string, initial: T) {
  const id = `${useLocation().key}/${name}`;
  const [value, setValue] = useState<T>(() => (states.has(id) ? states.get(id) as T : initial));
  useEffect(() => { states.set(id, value); }, [id, value]);
  return [value, setValue] as const;
}

/** Scrolls a page back to where it was left. Needs the page to be at its full height once it is `ready`. */
export function useKeptPlace(ready: boolean) {
  const { key } = useLocation();
  const returning = useNavigationType() === 'POP';
  useLayoutEffect(() => {
    if (!ready) return;
    // The app scrolls inside the body, not in the window.
    const place = places.get(key);
    if (returning && place) document.body.scrollTop = place;
    return () => { places.set(key, document.body.scrollTop); };
  }, [key, returning, ready]);
}

/** Where a back button leads: undefined for the screen the person came from, or `fallback` when they opened this one directly. */
export function useWayBack(fallback: string): string | undefined {
  useLocation();
  return window.history.state?.idx > 0 ? undefined : fallback;
}
