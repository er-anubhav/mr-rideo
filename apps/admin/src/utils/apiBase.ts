export const getApiBaseUrl = (): string => {
  if (typeof window !== 'undefined' && window.location.protocol === 'https:') {
    return '/api';
  }
  return process.env.REACT_APP_API_BASE_URL || 'http://222.167.207.239:8080/api';
};
