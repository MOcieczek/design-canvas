import { getComponent, getDsExport } from "../ds/registry";

/**
 * Short notices ("Copied Button", "Select a sketch screen first") shown with the design
 * system's own Toast. Nothing is shown if the design system has no Toast.
 */
type ToastManager = { add: (toast: { description?: string; timeout?: number }) => string };
type UseToastManager = () => { toasts: { id: string }[] };

const createManager = getDsExport<() => ToastManager>("createToastManager");
const useManager = getDsExport<UseToastManager>("useToastManager");
const manager = createManager?.();

/** Shows a notice for a couple of seconds. */
export function notify(description: string) {
  manager?.add({ description, timeout: 2500 });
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
    </Provider>
  );
}
