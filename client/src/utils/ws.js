export function createMatchSocket({ matchId, getLastSeq, onEvent, onStatus }) {
  let ws = null;
  let closedByClient = false;
  let reconnectTimer = null;
  let attempt = 0;

  function connect() {
    if (closedByClient) return;
    onStatus(attempt > 0 ? 'reconnecting' : 'connecting');

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const since = Math.max(0, getLastSeq());
    const url = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(
      matchId
    )}&since=${since}`;

    ws = new WebSocket(url);

    ws.onopen = () => {
      attempt = 0;
      onStatus('live');
    };

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        onEvent(payload);
      } catch {
        // ignore malformed message
      }
    };

    ws.onclose = () => {
      if (closedByClient) return;
      onStatus(navigator.onLine ? 'reconnecting' : 'offline');
      const delay = Math.min(5000, 600 * Math.pow(1.6, attempt));
      attempt += 1;
      reconnectTimer = setTimeout(connect, delay);
    };

    ws.onerror = () => {
      // onclose will handle reconnect
    };
  }

  connect();

  return {
    close() {
      closedByClient = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws && ws.readyState < WebSocket.CLOSING) {
        ws.close();
      }
    },
  };
}
