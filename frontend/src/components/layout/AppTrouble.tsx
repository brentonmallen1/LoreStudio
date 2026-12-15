import { Component, type ErrorInfo, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import EmptyState from "../common/EmptyState";
import { useAuthStore } from "../../stores/authStore";

/** Signed in, but the server is not answering yet (down, restarting, no network): retried by itself. */
export function ServerUnreachable() {
  const loadUser = useAuthStore((s) => s.loadUser);
  return (
    <main role="alert" aria-live="polite">
      <EmptyState
        copy={{
          title: "Can’t reach LoreStudio’s server",
          what: "It may be starting up or restarting. You are still signed in, and it tries again by itself.",
        }}
        action={{ label: "Try now", icon: RefreshCw, onClick: () => void loadUser() }}
      />
    </main>
  );
}

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("A page failed to draw", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main role="alert">
        <EmptyState
          copy={{
            title: "This page stopped working",
            what: "Something went wrong while drawing it. Your writing is kept: every keystroke is saved as you type. Try again, or go to another page.",
          }}
          action={{ label: "Try again", icon: RefreshCw, onClick: () => this.setState({ error: null }) }}
        />
      </main>
    );
  }
}

/** One page's failure stays on that page: going to another page starts it fresh. */
export function PageErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  return <Boundary key={pathname}>{children}</Boundary>;
}
