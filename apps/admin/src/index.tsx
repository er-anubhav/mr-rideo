import React from "react";
import ReactDOM from "react-dom/client";
import axios from "axios";
import "./index.css";
import App from "./App";

import { getApiBaseUrl } from "./utils/apiBase";

// Log all outgoing HTTP requests and attach Authorization header
axios.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('adminToken');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    const baseUrl = getApiBaseUrl();
    if (config.url && config.url.startsWith('/api') && !config.url.startsWith('http') && baseUrl.startsWith('http')) {
      config.url = config.url.replace('/api', baseUrl);
    }

    console.log(`[Admin API Request] ${config.method?.toUpperCase()} ${config.url}`, config.data || '');
    return config;
  },
  (error) => {
    console.error('[Admin API Request Error]', error);
    return Promise.reject(error);
  }
);

// Log all incoming HTTP responses and errors with retry for transient proxy drops (idempotent GET requests ONLY)
axios.interceptors.response.use(
  (response) => {
    console.log(`[Admin API Response ${response.status}] ${response.config.url}`, response.data);
    return response;
  },
  async (error) => {
    const config = error.config;
    const status = error.response?.status;
    const isIdempotent = config?.method?.toUpperCase() === 'GET';

    // Retry once for idempotent GET requests ONLY if Vercel proxy dropped socket connection (502/503/504/408/network drop)
    if (config && isIdempotent && !(config as any)._isRetry && (status === 502 || status === 503 || status === 504 || status === 408 || !status)) {
      (config as any)._isRetry = true;
      console.warn(`[Admin API Retry] Retrying request to ${config.url} after proxy error ${status || 'NETWORK'}...`);
      await new Promise((res) => setTimeout(res, 400));
      return axios(config);
    }

    console.error(
      `[Admin API Error ${status || 'NETWORK_ERROR'}] ${config?.url}:`,
      error.response?.data || error.message
    );
    return Promise.reject(error);
  }
);

const root = ReactDOM.createRoot(
  document.getElementById("root") as HTMLElement
);

root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);