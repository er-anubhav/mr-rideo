export const getApiBaseUrl = (): string => {
  const envUrl = process.env.REACT_APP_API_BASE_URL;
  if (envUrl) {
    if (typeof window !== 'undefined' && window.location.protocol === 'https:' && envUrl.startsWith('http://')) {
      return 'https://222.167.207.239.nip.io/api';
    }
    return envUrl;
  }
  return 'https://222.167.207.239.nip.io/api';
};

