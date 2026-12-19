// frontend/src/services/backendFailover.js
import { BACKEND_CONFIG } from '../config/backendConfig.js';
import { switchApiEndpoint } from './api.js';

const STORAGE_KEY_FAILOVER = 'MULTI_CLOUD_BACKEND_FAILOVER_ACTIVE';

const safeStorage = {
  getItem: (key) => (typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem(key) : (globalThis._mockStorage?.[key] || null)),
  setItem: (key, val) => {
    if (typeof window !== 'undefined' && window.localStorage) window.localStorage.setItem(key, val);
    else {
      if (!globalThis._mockStorage) globalThis._mockStorage = {};
      globalThis._mockStorage[key] = String(val);
    }
  },
  removeItem: (key) => {
    if (typeof window !== 'undefined' && window.localStorage) window.localStorage.removeItem(key);
    else if (globalThis._mockStorage) delete globalThis._mockStorage[key];
  }
};

let isFailedOver = safeStorage.getItem(STORAGE_KEY_FAILOVER) === 'true';
let consecutiveFailures = 0;
let primaryHealth = { healthy: true, latencyMs: null, lastChecked: null, data: null, error: null };
let secondaryHealth = { healthy: true, latencyMs: null, lastChecked: null, data: null, error: null };

// Listeners for reactive updates
const listeners = new Set();
function notifyListeners() {
  const state = getFailoverState();
  listeners.forEach((fn) => {
    try {
      fn(state);
    } catch (e) {
      console.error('[Failover Listener Error]', e);
    }
  });
}

export function subscribeFailover(fn) {
  listeners.add(fn);
  fn(getFailoverState());
  return () => listeners.delete(fn);
}

export function getFailoverState() {
  const currentWriter = isFailedOver ? 'Azure' : 'AWS';
  return {
    isFailedOver,
    activeUrl: isFailedOver ? BACKEND_CONFIG.secondary : BACKEND_CONFIG.primary,
    activeCloud: currentWriter,
    activeLocation: isFailedOver ? 'Azure Central India' : 'AWS Mumbai',
    activeWriterRole: isFailedOver ? 'Secondary Backend (Standby/Promoted)' : 'Primary Backend (Active)',
    primaryUrl: BACKEND_CONFIG.primary,
    secondaryUrl: BACKEND_CONFIG.secondary,
    primaryHealth,
    secondaryHealth,
    consecutiveFailures,
    activeWriter: isFailedOver ? 'azure' : 'aws',
    bannerText: `Active writer: ${currentWriter}`,
    bannerType: isFailedOver ? 'warning' : 'primary'
  };
}

// Initialize endpoint on script load
if (isFailedOver) {
  switchApiEndpoint(BACKEND_CONFIG.secondary);
} else {
  switchApiEndpoint(BACKEND_CONFIG.primary);
}

export async function checkEndpointHealth(baseUrl) {
  const t0 = performance.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4000);
    const res = await fetch(`${baseUrl}/health`, {
      signal: controller.signal,
      cache: 'no-store'
    });
    clearTimeout(timer);
    const latencyMs = Math.round(performance.now() - t0);

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return { healthy: true, latencyMs, data, status: res.status, error: null };
    }
    return { healthy: false, latencyMs, status: res.status, error: `HTTP ${res.status}` };
  } catch (err) {
    const latencyMs = Math.round(performance.now() - t0);
    return { healthy: false, latencyMs, error: err.message || 'Connection refused or timeout' };
  }
}

let pollInterval = null;

export async function pollHealthCycle() {
  // 1. Poll primary (AWS EC2)
  const p = await checkEndpointHealth(BACKEND_CONFIG.primary);
  primaryHealth = {
    healthy: p.healthy,
    latencyMs: p.latencyMs,
    lastChecked: Date.now(),
    data: p.data,
    error: p.error
  };

  // 2. Poll secondary (Azure VM)
  const s = await checkEndpointHealth(BACKEND_CONFIG.secondary);
  secondaryHealth = {
    healthy: s.healthy,
    latencyMs: s.latencyMs,
    lastChecked: Date.now(),
    data: s.data,
    error: s.error
  };

  // 3. Track connectivity failures on primary
  if (!p.healthy) {
    consecutiveFailures += 1;
    console.warn(`[Failover Monitor] AWS primary check failed (${consecutiveFailures}/3): ${p.error}`);
  } else {
    consecutiveFailures = 0;
  }

  // 4. Follow the Active Writer:
  // Detect active_database reported by either backend coordinator
  const pConfigured = p.data?.configured_database || 'aws';
  const pActive = p.data?.active_database ? String(p.data.active_database).toLowerCase() : null;
  const sConfigured = s.data?.configured_database || 'azure';
  const sActive = s.data?.active_database ? String(s.data.active_database).toLowerCase() : null;

  // Resolve authoritative active writer
  let coordinatorWriter = null;
  if (p.healthy && pActive) {
    coordinatorWriter = pActive;
  } else if (s.healthy && sActive) {
    coordinatorWriter = sActive;
  }

  // Check if primary reports active_database different from its own configured database ('aws')
  const primaryReportsDifferent = p.healthy && pActive && pActive !== pConfigured;

  // Evaluate Routing Decision:
  // If active writer is Azure (or AWS /health reports active_database different from 'aws',
  // or primary failed 3 consecutive times), route all API calls to Azure.
  const shouldRouteToAzure = (coordinatorWriter === 'azure') || primaryReportsDifferent || (consecutiveFailures >= 3);

  if (shouldRouteToAzure) {
    if (!isFailedOver) {
      console.log(`[Failover Monitor] Active writer is Azure (coordinatorWriter=${coordinatorWriter}, primaryReportsDifferent=${primaryReportsDifferent}). Routing all API calls to Azure secondary.`);
      isFailedOver = true;
      safeStorage.setItem(STORAGE_KEY_FAILOVER, 'true');
      switchApiEndpoint(BACKEND_CONFIG.secondary);
    }
  } else if (coordinatorWriter === 'aws') {
    // Switch back only when the coordinator says aws again
    if (isFailedOver) {
      console.log('[Failover Monitor] Coordinator reports active_writer is AWS. Switching all API calls back to AWS primary.');
      isFailedOver = false;
      safeStorage.removeItem(STORAGE_KEY_FAILOVER);
      switchApiEndpoint(BACKEND_CONFIG.primary);
    }
  }

  notifyListeners();
}

export function startBackendFailoverMonitor() {
  if (pollInterval) return;
  pollHealthCycle();
  pollInterval = setInterval(pollHealthCycle, 5000);
  console.log('[Failover Monitor] Started app-wide backend failover monitoring (interval: 5000ms).');
}

export function stopBackendFailoverMonitor() {
  if (pollInterval) {
    clearInterval(pollInterval);
    pollInterval = null;
  }
}

// Reset back to primary (manual operator reset, or called on failback)
export function resetFrontendToPrimary() {
  isFailedOver = false;
  consecutiveFailures = 0;
  safeStorage.removeItem(STORAGE_KEY_FAILOVER);
  switchApiEndpoint(BACKEND_CONFIG.primary);
  console.log('[Failover Monitor] Reset active endpoint to AWS primary.');
  notifyListeners();
}

// Force switch for testing simulation
export function simulateFailoverToAzure() {
  isFailedOver = true;
  safeStorage.setItem(STORAGE_KEY_FAILOVER, 'true');
  switchApiEndpoint(BACKEND_CONFIG.secondary);
  notifyListeners();
}
