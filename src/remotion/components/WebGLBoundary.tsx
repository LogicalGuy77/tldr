import React from "react";

interface WebGLBoundaryProps {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}

interface WebGLBoundaryState {
  hasError: boolean;
}

/**
 * Lightweight boundary around Remotion <ThreeCanvas> so environments without
 * WebGL gracefully fall back to the 2D vector stage without interrupting playback.
 */
export class WebGLBoundary extends React.Component<
  WebGLBoundaryProps,
  WebGLBoundaryState
> {
  constructor(props: WebGLBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): WebGLBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.warn("[tldr; 3D] WebGL fallback triggered:", error.message);
  }

  render() {
    if (this.state.hasError) {
      return this.props.fallback ?? null;
    }
    return this.props.children;
  }
}
