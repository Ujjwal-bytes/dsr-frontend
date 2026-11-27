import React, { createContext, useContext, useState, useEffect } from 'react';
import API from '../lib/api';
import { roleHasPermission } from '../lib/access';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem('dsr_user');
    return saved ? JSON.parse(saved) : null;
  });
  const [token, setToken] = useState(() => localStorage.getItem('dsr_token'));
  const [loading, setLoading] = useState(true);
  const [selectedOutlet, setSelectedOutlet] = useState(() => {
    const savedOutlet = localStorage.getItem('dsr_selected_outlet');
    return savedOutlet ? JSON.parse(savedOutlet) : null;
  });

  useEffect(() => {
    if (token) {
      API.get('/auth/me')
        .then((res) => {
          if (res.data.success) {
            const userData = res.data.data.user;
            setUser(userData);
            localStorage.setItem('dsr_user', JSON.stringify(userData));

            // Set initial selected outlet if not already set
            if (userData.outletAccess && userData.outletAccess.length > 0) {
              const currentSaved = localStorage.getItem('dsr_selected_outlet');
              if (!currentSaved) {
                setSelectedOutlet(userData.outletAccess[0]);
                localStorage.setItem('dsr_selected_outlet', JSON.stringify(userData.outletAccess[0]));
              }
            }
          }
        })
        .catch(() => {
          logout();
        })
        .finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, [token]);

  const login = async (loginId, password) => {
    const res = await API.post('/auth/login', { loginId, password });
    if (res.data.success) {
      const { token: authToken, user: userData } = res.data.data;
      setToken(authToken);
      setUser(userData);
      localStorage.setItem('dsr_token', authToken);
      localStorage.setItem('dsr_user', JSON.stringify(userData));

      if (userData.outletAccess && userData.outletAccess.length > 0) {
        setSelectedOutlet(userData.outletAccess[0]);
        localStorage.setItem('dsr_selected_outlet', JSON.stringify(userData.outletAccess[0]));
      } else {
        setSelectedOutlet(null);
        localStorage.removeItem('dsr_selected_outlet');
      }
      return userData;
    }
    throw new Error(res.data.message || 'Login failed');
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    setSelectedOutlet(null);
    localStorage.removeItem('dsr_token');
    localStorage.removeItem('dsr_user');
    localStorage.removeItem('dsr_selected_outlet');
  };

  const switchOutlet = (outlet) => {
    setSelectedOutlet(outlet);
    localStorage.setItem('dsr_selected_outlet', JSON.stringify(outlet));
  };

  const hasPermission = (permissionCode) => roleHasPermission(user, permissionCode);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        selectedOutlet,
        login,
        logout,
        switchOutlet,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
