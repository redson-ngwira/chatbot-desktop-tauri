import {
  createContext, useCallback, useContext, useState,
  type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode,
} from 'react';

interface TabsContextValue {
  value: string;
  setValue(value: string): void;
}

const TabsContext = createContext<TabsContextValue | null>(null);

export interface TabsProps {
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  className?: string;
  children?: ReactNode;
}

export function Tabs({ value, defaultValue = '', onValueChange, className = '', children }: TabsProps) {
  const [uncontrolled, setUncontrolled] = useState(defaultValue);
  const current = value ?? uncontrolled;
  const setValue = useCallback((next: string) => {
    if (value === undefined) setUncontrolled(next);
    onValueChange?.(next);
  }, [value, onValueChange]);
  return (
    <TabsContext.Provider value={{ value: current, setValue }}>
      <div className={`cm-tabs ${className}`.trim()}>{children}</div>
    </TabsContext.Provider>
  );
}

export function TabsList({ className = '', ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div role="tablist" className={`cm-tabs-list ${className}`.trim()} {...rest} />;
}

export interface TabsTriggerProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
}

export function TabsTrigger({ value, className = '', onClick, type = 'button', ...rest }: TabsTriggerProps) {
  const ctx = useContext(TabsContext);
  if (ctx === null) throw new Error('TabsTrigger must be used inside <Tabs>.');
  const active = ctx.value === value;
  return (
    <button
      type={type}
      role="tab"
      aria-selected={active}
      data-state={active ? 'active' : 'inactive'}
      className={`cm-tabs-trigger ${className}`.trim()}
      onClick={(event) => { ctx.setValue(value); onClick?.(event); }}
      {...rest}
    />
  );
}

export interface TabsContentProps extends HTMLAttributes<HTMLDivElement> {
  value: string;
}

export function TabsContent({ value, children, ...rest }: TabsContentProps) {
  const ctx = useContext(TabsContext);
  if (ctx === null) throw new Error('TabsContent must be used inside <Tabs>.');
  if (ctx.value !== value) return null;
  return <div role="tabpanel" {...rest}>{children}</div>;
}
