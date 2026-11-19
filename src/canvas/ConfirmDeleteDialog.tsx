import { useEffect } from "react";
import type { Spec } from "../spec/types";
import { Button, ModalBackdrop, ModalClose, ModalDescription, ModalPopup, ModalPortal, ModalRoot, ModalTitle, Stack, hasModal } from "../ui";

function PlainConfirmDialog({
  spec,
  onConfirm,
  onCancel,
}: {
  spec: Spec;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(7,13,16,0.35)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 50,
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: 12,
          boxShadow: "0px 4px 13px rgba(96,96,116,0.18), 0px 1px 3px rgba(62,65,86,0.15)",
          padding: 20,
          width: 320,
          fontFamily: "Inter, sans-serif",
        }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 style={{ fontSize: 14, fontWeight: 600, color: "#070d10", margin: 0 }}>
          Delete "{spec.name}"?
        </h2>
        <p style={{ fontSize: 12, color: "#606174", marginTop: 8, marginBottom: 20, lineHeight: 1.5 }}>
          This removes its spec file from ./specs. This can't be undone.
        </p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button
            onClick={onCancel}
            style={{
              fontSize: 13,
              fontWeight: 500,
              color: "#323241",
              background: "#f4f5f6",
              border: "none",
              borderRadius: 8,
              padding: "6px 12px",
              cursor: "pointer",
            }}
          >
            Cancel
          </button>
          <button
            onClick={onConfirm}
            autoFocus
            style={{
              fontSize: 13,
              fontWeight: 600,
              color: "#ffffff",
              background: "#e2483f",
              border: "none",
              borderRadius: 8,
              padding: "6px 12px",
              cursor: "pointer",
            }}
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Deleting a frame is irreversible, so it asks first — with the design
 * system's own Modal (a focused, single-purpose task, laid out as its
 * composition guide describes: title, body, right-aligned actions) when it has
 * one, else a plain canvas-drawn dialog.
 */
export function ConfirmDeleteDialog(props: { spec: Spec; onConfirm: () => void; onCancel: () => void }) {
  if (!hasModal) return <PlainConfirmDialog {...props} />;
  const { spec, onConfirm, onCancel } = props;
  return (
    <ModalRoot open onOpenChange={(open: boolean) => !open && onCancel()}>
      <ModalPortal>
        <ModalBackdrop />
        <ModalPopup>
          <ModalTitle>Delete "{spec.name}"?</ModalTitle>
          <ModalDescription>This removes its spec file from ./specs. This can't be undone.</ModalDescription>
          <Stack direction="row" justify="end" gap="3">
            <ModalClose render={<Button variant="secondary">Cancel</Button>} />
            <Button variant="destructive" onClick={onConfirm} autoFocus>
              Delete
            </Button>
          </Stack>
        </ModalPopup>
      </ModalPortal>
    </ModalRoot>
  );
}
