import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

type SelectionContextValue = {
  selectedSpecId: string | null;
  setSelectedSpecId: (id: string | null) => void;
};

const SelectionContext = createContext<SelectionContextValue | null>(null);

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [selectedSpecId, setSelectedSpecId] = useState<string | null>(null);
  const value = useMemo(() => ({ selectedSpecId, setSelectedSpecId }), [selectedSpecId]);
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function useSelection() {
  const ctx = useContext(SelectionContext);
  if (!ctx) throw new Error("useSelection must be used within SelectionProvider");
  return ctx;
}
