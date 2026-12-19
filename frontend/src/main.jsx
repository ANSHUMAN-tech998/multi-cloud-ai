import React, { Component, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null, errorInfo: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('[ErrorBoundary caught error]:', error, errorInfo);
    this.setState({ errorInfo });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: 40, background: '#090d16', color: '#f87171', fontFamily: 'monospace', minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
          <div style={{ maxWidth: 700, background: '#111827', border: '1px solid #374151', borderRadius: 16, padding: 32, boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)' }}>
            <h1 style={{ fontSize: 22, color: '#f87171', marginBottom: 12, fontWeight: 'bold' }}>Application Render Error</h1>
            <p style={{ color: '#fbbf24', fontSize: 14, marginBottom: 16 }}>{this.state.error?.toString()}</p>
            <pre style={{ background: '#030712', padding: 16, borderRadius: 8, overflow: 'auto', fontSize: 11, color: '#94a3b8', textAlign: 'left', maxHeight: 200 }}>
              {this.state.errorInfo?.componentStack || this.state.error?.stack}
            </pre>
            <div style={{ marginTop: 24, display: 'flex', gap: 12, justifyContent: 'center' }}>
              <button 
                onClick={() => { localStorage.clear(); window.location.reload(); }}
                style={{ padding: '10px 20px', background: '#e11d48', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold', fontSize: 12 }}
              >
                Clear LocalStorage &amp; Reload
              </button>
              <button 
                onClick={() => window.location.reload()}
                style={{ padding: '10px 20px', background: '#3b82f6', color: '#fff', border: 'none', borderRadius: 8, cursor: 'pointer', fontWeight: 'bold', fontSize: 12 }}
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Global window error listener for unhandled script errors
if (typeof window !== 'undefined') {
  window.addEventListener('error', (event) => {
    console.error('[Global Window Error]:', event.error || event.message);
    const root = document.getElementById('root');
    if (root && (!root.innerHTML || root.innerHTML.trim() === '')) {
      root.innerHTML = `
        <div style="padding: 40px; background: #090d16; color: #f87171; font-family: monospace; min-height: 100vh; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center;">
          <div style="max-width: 700px; background: #111827; border: 1px solid #374151; border-radius: 16px; padding: 32px; box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.5);">
            <h1 style="font-size: 22px; color: #f87171; margin-bottom: 12px; font-weight: bold;">Uncaught JavaScript Error</h1>
            <p style="color: #fbbf24; font-size: 14px; margin-bottom: 16px;">${event.message || 'Script error'}</p>
            <pre style="background: #030712; padding: 16px; border-radius: 8px; overflow: auto; font-size: 11px; color: #94a3b8; text-align: left; max-height: 200px;">
              ${event.error?.stack || event.filename + ':' + event.lineno}
            </pre>
            <div style="margin-top: 24px; display: flex; gap: 12px; justify-content: center;">
              <button onclick="localStorage.clear(); window.location.reload();" style="padding: 10px 20px; background: #e11d48; color: #fff; border: none; border-radius: 8px; cursor: pointer; font-weight: bold; font-size: 12px;">
                Clear LocalStorage &amp; Reload
              </button>
              <button onclick="window.location.reload();" style="padding: 10px 20px; background: #3b82f6; color: #fff; border: none; border-radius: 8px; cursor: pointer; font-weight: bold; font-size: 12px;">
                Reload Page
              </button>
            </div>
          </div>
        </div>
      `;
    }
  });
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
