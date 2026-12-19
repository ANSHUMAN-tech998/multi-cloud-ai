// frontend/src/config/backendConfig.js
/**
 * Multi-Cloud Backend Endpoint Configuration
 * - Primary: AWS EC2 t3.micro with Elastic IP (ap-south-1 Mumbai)
 * - Secondary: Azure B1s VM (Standard Static IP, East US)
 */

export const BACKEND_CONFIG = {
  primary: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_AWS_BACKEND_URL) || 'http://13.234.199.70:8000',
  secondary: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_AZURE_BACKEND_URL) || 'http://172.198.162.220:8000',
  primaryLabel: 'AWS Mumbai (EC2 Elastic IP: 13.234.199.70)',
  secondaryLabel: 'Azure East US (VM Static IP: 172.198.162.220)',
};
