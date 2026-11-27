import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

/** A node inside a frame: which frame, and its path through the tree ("0.1.leadingIcon"). */
export type NodeRef = { specId: string; path: string };

export type Mode = "play" | "edit";

type SelectionContextValue = {
  selectedSpecId: string | null;
  setSelectedSpecId: (id: string | null) => void;
  /** play: use the frames. edit: clicking inside a frame selects a component instead of using
   * it, with the inspector, and (on the canvas) the component panel and drag-to-place. */
  mode: Mode;
  setMode: (mode: Mode) => void;
  /** Frame contents are selectable, not usable. */
  editMode: boolean;
  /** Edit mode on the canvas: the same, with the component panel and sketch frames. */
  createMode: boolean;
  /** A frame to bring into view (a new screen was just made); the canvas clears it. */
  focusRequest: string | null;
  setFocusRequest: (id: string | null) => void;
  selectedNode: NodeRef | null;
  setSelectedNode: (node: NodeRef | null) => void;
  hoveredNode: NodeRef | null;
  setHoveredNode: (node: NodeRef | null) => void;
};

const SelectionContext = createContext<SelectionContextValue | null>(null);

export function SelectionProvider({ children }: { children: ReactNode }) {
  const [selectedSpecId, setSelectedSpecId] = useState<string | null>(null);
  const [mode, setModeState] = useState<Mode>("play");
  const [focusRequest, setFocusRequest] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<NodeRef | null>(null);
  const [hoveredNode, setHoveredNode] = useState<NodeRef | null>(null);
  const value = useMemo(
    () => ({
      selectedSpecId,
      setSelectedSpecId,
      mode,
      setMode: (next: Mode) => {
        setModeState(next);
        if (next === "play") {
          setSelectedNode(null);
          setHoveredNode(null);
        }
      },
      editMode: mode === "edit",
      createMode: mode === "edit",
      focusRequest,
      setFocusRequest,
      selectedNode,
      setSelectedNode,
      hoveredNode,
      setHoveredNode,
    }),
    [selectedSpecId, mode, focusRequest, selectedNode, hoveredNode],
  );
  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
}

export function useSelection() {
  const ctx = useContext(SelectionContext);
  if (!ctx) throw new Error("useSelection must be used within SelectionProvider");
  return ctx;
}
