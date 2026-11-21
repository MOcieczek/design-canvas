import { Component, type ReactNode } from "react";

type Props = { children: ReactNode; fallback: (error: Error) => ReactNode; /** When this changes, a caught error is cleared and the children are tried again. */ resetKey?: unknown };
type State = { error: Error | null };

/**
 * Some real components throw when rendered outside a required ancestor
 * (e.g. a compound component's sub-part reading context its Root provides —
 * Base UI's Accordion.Trigger throws if there's no Accordion.Root/Item
 * above it). Bare no-props rendering can hit this for any design system,
 * not just one — without a boundary, one such component crashes the whole
 * tab/card instead of just itself.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (this.state.error) return this.props.fallback(this.state.error);
    return this.props.children;
  }
}
