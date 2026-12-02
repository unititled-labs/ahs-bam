(() => {
  function initOnlineCounter() {
    const countEl = document.getElementById('online-count');
    const labelEl = document.getElementById('online-label');
    if (!countEl || !labelEl) return;

    const SESSION_KEY = 'ahs_bam_visitor_id';
    let visitorId = sessionStorage.getItem(SESSION_KEY);
    if (!visitorId) {
      visitorId = crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      sessionStorage.setItem(SESSION_KEY, visitorId);
    }

    const updateDisplay = (count) => {
      if (typeof count !== 'number' || Number.isNaN(count)) return;
      countEl.textContent = count.toLocaleString();
      labelEl.textContent = count === 1 ? 'Student Online' : 'Students Online';
    };

    const sendHeartbeat = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/api/online', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: visitorId }),
          keepalive: true,
        });
        if (!res.ok) return;
        const data = await res.json();
        updateDisplay(data.online);
      } catch {
        // Silently ignore when running locally without Cloudflare Pages Functions
      }
    };

    const sendLeave = () => {
      const body = JSON.stringify({ id: visitorId, action: 'leave' });
      if (navigator.sendBeacon) {
        navigator.sendBeacon('/api/online', new Blob([body], { type: 'application/json' }));
      }
    };

    sendHeartbeat();
    setInterval(sendHeartbeat, 20000);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) sendHeartbeat();
    });
    window.addEventListener('pagehide', sendLeave);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initOnlineCounter);
  } else {
    initOnlineCounter();
  }
})();
