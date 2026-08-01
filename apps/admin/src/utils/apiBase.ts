export const getApiBaseUrl = (): string => {
  return process.env.REACT_APP_API_BASE_URL || 'https://222.167.207.239.nip.io/api';
};
