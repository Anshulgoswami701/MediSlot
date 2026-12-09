import { Component } from "react";
import { Button } from "./ui";

export class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error("React render error:", error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <main className="grid min-h-screen place-items-center bg-slate-50 p-6 text-slate-900">
        <section className="w-full max-w-lg rounded-2xl border border-red-200 bg-white p-6 shadow-sm" role="alert">
          <h1 className="text-xl font-bold">This page could not be displayed.</h1>
          <p className="mt-2 text-slate-600">Try loading the page again. If the problem continues, return later.</p>
          <Button
            className="mt-4"
            onClick={() => this.setState({ hasError: false })}
            variant="secondary"
          >
            Try again
          </Button>
        </section>
      </main>
    );
  }
}
