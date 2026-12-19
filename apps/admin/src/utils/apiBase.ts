export const getApiBaseUrl = (): string => {
  const envUrl = process.env.REACT_APP_API_BASE_URL;
  if (envUrl) {
    if (typeof window !== 'undefined' && window.location.protocol === 'https:' && envUrl.startsWith('http://')) {
      return 'https://api.mrrideo.com/api';
    }
    return envUrl;
  }
  return 'https://api.mrrideo.com/api';
};

