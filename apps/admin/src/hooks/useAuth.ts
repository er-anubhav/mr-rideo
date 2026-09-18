import { useState, useEffect } from 'react';
import axios from 'axios';

import { getApiBaseUrl } from '../utils/apiBase';

interface User {
  id: string;
  name: string;
  role: string;
  email: string;
}

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  login: (credentials: { username: string; password: string }) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
}

export function useAuth(): AuthState {
  const [user, setUser] = useState<User | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('adminToken');
    if (token) {
      setIsAuthenticated(true);
    }
  }, []);

  const login = async (credentials: { username: string; password: string }): Promise<{ success: boolean; error?: string }> => {
    try {
      const apiBase = getApiBaseUrl();
      const response = await axios.post(`${apiBase}/auth/login`, credentials);
      const { token, user } = response.data;
      localStorage.setItem('adminToken', token);
      setUser(user);
      setIsAuthenticated(true);
      return { success: true };
    } catch (error: any) {
      console.error('Login failed:', error);
      const serverDetail = error.response?.data?.detail || error.response?.data?.error || error.response?.data?.message;
      let errorMsg = serverDetail;
      if (!errorMsg) {
        if (error.code === 'ERR_NETWORK' || error.message === 'Network Error') {
          errorMsg = 'Network Error: Cannot connect to API server. Please check connection.';
        } else {
          errorMsg = 'Invalid credentials. Please check and try again.';
        }
      }
      return { success: false, error: errorMsg };
    }
  };

  const logout = () => {
    localStorage.removeItem('adminToken');
    setUser(null);
    setIsAuthenticated(false);
  };

  return { user, isAuthenticated, login, logout };
}