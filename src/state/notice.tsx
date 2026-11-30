import { useEffect, useRef } from "react";
import { getComponent, getDsExport } from "../ds/registry";
import { useSaveError } from "../spec/store";

/**
 * Short notices ("Copied Button", "Select a sketch screen first") shown with the design
 * system's own Toast. Nothing is shown if the design system has no Toast.
 */
type ToastManager = {
  add: (toast: { description?: string; timeout?: number; type?: string }) => string;
  update: (id: string, toast: { description?: string }) => void;
  close: (id: string) => void;
};
type UseToastManager = () => { toasts: { id: string }[] };

const createManager = getDsExport<() => ToastManager>("createToastManager");
const useManager = getDsExport<UseToastManager>("useToastManager");
const manager = createManager?.();

/** Shows a notice for a couple of seconds. */
export function notify(description: string) {
  manager?.add({ description, timeout: 2500 });
}

/** Shows a red warning (something didn't work) for a few seconds. */
export function warn(description: string) {
  manager?.add({ description, type: "error", timeout: 6000 });
}

/**
 * A red warning that stays up for as long as edits can't be written to their files
 * (styled from `data-type="error"` in index.css), and a short "Saved" once they are.
 */
function SaveWarning() {
  const error = useSaveError();
  const toastId = useRef<string | null>(null);
  useEffect(() => {
    if (!manager) return;
    if (error) {
      const description = `Not saved: ${error}. Retrying…`;
      if (toastId.current) manager.update(toastId.current, { description });
      else toastId.current = manager.add({ description, type: "error", timeout: 0 });
    } else if (toastId.current) {
      manager.close(toastId.current);
      toastId.current = null;
      notify("All edits saved");
    }
  }, [error]);
  return null;
}

function NoticeList() {
  const { toasts } = useManager!();
  const Root = getComponent("ToastRoot")!;
  const Content = getComponent("ToastContent")!;
  const Description = getComponent("ToastDescription")!;
  return (
    <>
      {toasts.map((toast) => (
        <Root key={toast.id} toast={toast}>
          <Content>
            <Description />
          </Content>
        </Root>
      ))}
    </>
  );
}

/** Mount once, near the app root. */
export function NoticeHost() {
  const Provider = getComponent("ToastProvider");
  const Portal = getComponent("ToastPortal");
  const Viewport = getComponent("ToastViewport");
  if (!manager || !useManager || !Provider || !Portal || !Viewport || !getComponent("ToastRoot") || !getComponent("ToastContent") || !getComponent("ToastDescription")) return null;
  return (
    <Provider toastManager={manager}>
      <Portal>
        <Viewport>
          <NoticeList />
        </Viewport>
      </Portal>
      <SaveWarning />
    </Provider>
  );
}
