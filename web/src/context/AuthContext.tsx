import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

export interface User {
  id: string;
  email: string;
  full_name: string;
  phone_number?: string | null;
  share_phone_with_matches: boolean;
  role: string;
  is_active: boolean;
}

interface AuthContextType {
  token: string | null;
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (token: string, user: User) => void;
  logout: () => void;
  updateUser: (user: Partial<User>) => void;
  setFreshToken: (token: string, user?: User) => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('ifind_token'));
  const [user, setUser] = useState<User | null>(() => {
    const saved = localStorage.getItem('ifind_user');
    if (!saved) return null;
    try {
      return JSON.parse(saved);
    } catch {
      return null;
    }
  });
  const [isLoading, setIsLoading] = useState(true);

  const logout = useCallback(() => {
    localStorage.removeItem('ifind_token');
    localStorage.removeItem('ifind_user');
    setToken(null);
    setUser(null);
  }, []);

  const login = useCallback((newToken: string, newUser: User) => {
    localStorage.setItem('ifind_token', newToken);
    localStorage.setItem('ifind_user', JSON.stringify(newUser));
    setToken(newToken);
    setUser(newUser);
  }, []);

  const setFreshToken = useCallback((newToken: string, newUser?: User) => {
    localStorage.setItem('ifind_token', newToken);
    setToken(newToken);
    if (newUser) {
      localStorage.setItem('ifind_user', JSON.stringify(newUser));
      setUser(newUser);
    }
  }, []);

  const updateUser = useCallback((updated: Partial<User>) => {
    setUser((prev) => {
      if (!prev) return null;
      const next = { ...prev, ...updated };
      localStorage.setItem('ifind_user', JSON.stringify(next));
      return next;
    });
  }, []);

  useEffect(() => {
    // Initial verification
    const storedToken = localStorage.getItem('ifind_token');
    if (storedToken) {
      setToken(storedToken);
    } else {
      setToken(null);
      setUser(null);
    }
    setIsLoading(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        isAuthenticated: !!token,
        isLoading,
        login,
        logout,
        updateUser,
        setFreshToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
