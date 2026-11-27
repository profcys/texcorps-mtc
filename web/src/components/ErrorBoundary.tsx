import { Component, type ReactNode } from "react";

/** Keeps one broken screen from blanking the whole app; shows a retry message in Korean. */
export class ErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidUpdate(prev: { resetKey?: string }) { if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null }); }
  componentDidCatch(error: Error) { console.error("[ui]", error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="rounded-md border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
        화면을 표시하는 중 오류가 발생했습니다. 입력한 내용은 서버에 저장되어 있습니다. 새로고침 후 다시 시도하세요.
        <div className="mt-1 text-xs text-rose-600">{this.state.error.message}</div>
        <button className="mt-2 rounded border border-rose-300 bg-white px-3 py-1" onClick={() => location.reload()}>새로고침</button>
      </div>
    );
  }
}
