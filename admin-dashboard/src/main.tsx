import React from 'react'
import ReactDOM from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { GoogleOAuthProvider } from '@react-oauth/google'
import App from './App.tsx'
import './index.css'

const GOOGLE_CLIENT_ID = "294451720950-dfpc40a4vkj2vekb0cug77rja0livqfm.apps.googleusercontent.com";

// Auto-recover once if a lazy-loaded Vite chunk is missing right after a fresh deployment
window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault();
  const key = 'logistel_chunk_reload_ts';
  const last = Number(sessionStorage.getItem(key) || '0');
  if (Date.now() - last > 15000) {
    sessionStorage.setItem(key, String(Date.now()));
    window.location.reload();
  }
});

// Global TanStack Query client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 30,
      retry: 1,
      refetchOnWindowFocus: true,
    },
  },
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </GoogleOAuthProvider>
  </React.StrictMode>,
)

