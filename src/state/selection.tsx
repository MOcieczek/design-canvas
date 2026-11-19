import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

/** A node inside a frame: which frame, and its path through the tree ("0.1.leadingIcon"). */
export type NodeRef = { specId: string; path: string };

type SelectionContextValue = {
  selectedSpecId: string | null;
  setSelectedSpecId: (id: string | null) => void;
  /** Edit mode: clicking inside a frame selects a component instead of using it. */
  editMode: boolean;
  setEditMode: (on: boolean) => void;
  selectedNode: NodeRef | null;
  setSelectedNode: (node: NodeRef | null) => void;
  hoveredNode: NodeRef | null;
  setHoveredNode: (node: NodeRef | null) => void;
};

const SelectionContext = createContext<SelectionContextValue | null>(null);

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [selectedSpecId, setSelectedSpecId] = useState<string | null>(null);
  const [editMode, setEditModeState] = useState(false);
  const [selectedNode, setSelectedNode] = useState<NodeRef | null>(null);
  const [hoveredNode, setHoveredNode] = useState<NodeRef | null>(null);
  const value = useMemo(
    () => ({
      selectedSpecId,
      setSelectedSpecId,
      editMode,
      setEditMode: (on: boolean) => {
        setEditModeState(on);
        if (!on) {
          setSelectedNode(null);
          setHoveredNode(null);
        }
      },
      selectedNode,
      setSelectedNode,
      hoveredNode,
      setHoveredNode,
    }),
    [selectedSpecId, editMode, selectedNode, hoveredNode],
  );
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function useSelection() {
  const ctx = useContext(SelectionContext);
  if (!ctx) throw new Error("useSelection must be used within SelectionProvider");
  return ctx;
}
