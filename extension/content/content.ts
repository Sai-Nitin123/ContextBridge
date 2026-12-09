import { getAdapterForCurrentPage } from '../../src/adapters/index';

const globalWin = window as Window & { 
  __CONTEXTBRIDGE_CONTENT_LOADED__?: boolean;
  __CONTEXTBRIDGE_OBSERVER__?: MutationObserver;
};

const isTopFrame = window === window.top;
const alreadyLoaded = globalWin.__CONTEXTBRIDGE_CONTENT_LOADED__;

if (isTopFrame && !alreadyLoaded) {
  globalWin.__CONTEXTBRIDGE_CONTENT_LOADED__ = true;
  console.log('[ContextBridge] Content script loaded on:', window.location.href, '| topFrame:', isTopFrame);

  // Best-effort readiness ping
  try {
    const readyPromise = chrome.runtime.sendMessage({
      type: 'CONTENT_SCRIPT_READY',
      url: window.location.href,
    });
    if (readyPromise && typeof (readyPromise as Promise<unknown>).catch === 'function') {
      (readyPromise as Promise<unknown>).catch(() => {});
    }
  } catch {}

  const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  // --- MutationObserver: passively detect new messages appearing ---
  const startMutationObserver = () => {
    if (globalWin.__CONTEXTBRIDGE_OBSERVER__) return;
    
    const adapter = getAdapterForCurrentPage(window.location.href, document);
    if (adapter.id !== 'chatgpt') return;

    const observer = new MutationObserver((mutations) => {
      let shouldReExtract = false;
      for (const m of mutations) {
        if (m.type === 'childList' && m.addedNodes.length > 0) {
          for (const node of m.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE) {
              const el = node as Element;
              if (el.matches?.('[data-message-author-role], [data-testid^="conversation-turn"], [data-turn], article, .agent-turn, .user-turn, div[class*="conversation-turn"], div[class*="turn"], div[class*="message"]')) {
                shouldReExtract = true;
                break;
              }
              if (el.querySelector?.('[data-message-author-role], [data-testid^="conversation-turn"], [data-turn], article, .agent-turn, .user-turn, div[class*="conversation-turn"], div[class*="turn"], div[class*="message"]')) {
                shouldReExtract = true;
                break;
              }
            }
          }
        }
        if (shouldReExtract) break;
      }
      if (shouldReExtract) {
        console.log('[ContextBridge] MutationObserver detected new message nodes');
        setTimeout(() => {
          chrome.runtime.sendMessage({ type: 'CONVERSATION_UPDATED', url: window.location.href }).catch(() => {});
        }, 500);
      }
    });

    observer.observe(document.body, { childList: true, subtree: true });
    globalWin.__CONTEXTBRIDGE_OBSERVER__ = observer;
    console.log('[ContextBridge] MutationObserver started for ChatGPT');
  };

  setTimeout(startMutationObserver, 1000);

  // SPA navigation detection
  let lastUrl = window.location.href;
  const urlCheckInterval = setInterval(() => {
    if (window.location.href !== lastUrl) {
      console.log('[ContextBridge] SPA navigation detected:', lastUrl, '->', window.location.href);
      lastUrl = window.location.href;
      if (globalWin.__CONTEXTBRIDGE_OBSERVER__) {
        globalWin.__CONTEXTBRIDGE_OBSERVER__.disconnect();
        globalWin.__CONTEXTBRIDGE_OBSERVER__ = undefined;
      }
      setTimeout(startMutationObserver, 500);
    }
  }, 1000);

  window.addEventListener('beforeunload', () => {
    clearInterval(urlCheckInterval);
    if (globalWin.__CONTEXTBRIDGE_OBSERVER__) {
      globalWin.__CONTEXTBRIDGE_OBSERVER__.disconnect();
    }
  });

  chrome.runtime.onMessage.addListener((request, _sender, sendResponse) => {
    if (request.type === 'DETECT_PLATFORM') {
      const adapter = getAdapterForCurrentPage(window.location.href, document);
      const isDetected = adapter.detect(window.location.href, document);
      sendResponse({
        detected: isDetected,
        adapterId: adapter.id,
        adapterName: adapter.name,
        url: window.location.href,
        title: document.title,
      });
      return true;
    }

    if (request.type === 'EXTRACT_CONVERSATION') {
      (async () => {
        try {
          const adapter = getAdapterForCurrentPage(window.location.href, document);
          console.log('[ContextBridge] EXTRACT_CONVERSATION requested, adapter:', adapter.id);
          
          let conversation = await adapter.getConversation(document);
          console.log('[ContextBridge] Initial extraction:', conversation.messages.length, 'messages');

          // Retry with increasing delays for ChatGPT hydration
          if (conversation.messages.length === 0 && adapter.id === 'chatgpt') {
            for (let retry = 0; retry < 8; retry++) {
              await sleep(500 * (retry + 1)); // 500ms, 1s, 1.5s, 2s, 2.5s, 3s, 3.5s, 4s
              conversation = await adapter.getConversation(document);
              console.log('[ContextBridge] Retry', retry + 1, ':', conversation.messages.length, 'messages');
              if (conversation.messages.length > 0) break;
            }
          }

          sendResponse({
            success: true,
            conversation,
            adapterId: adapter.id,
            adapterName: adapter.name,
          });
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : String(err);
          console.error('[ContextBridge] Extraction error:', message);
          sendResponse({
            success: false,
            error: message,
          });
        }
      })();
      return true;
    }

    if (request.type === 'INJECT_PROMPT') {
      const adapter = getAdapterForCurrentPage(window.location.href, document);
      if (adapter.injectPrompt) {
        adapter
          .injectPrompt(request.prompt, document)
          .then((injected) => {
            sendResponse({ success: injected, adapterName: adapter.name });
          })
          .catch((err: unknown) => {
            const message = err instanceof Error ? err.message : String(err);
            sendResponse({ success: false, error: message });
          });
      } else {
        sendResponse({ success: false, error: 'Adapter does not support direct injection' });
      }
      return true;
    }

    if (request.type === 'RESET_CONTENT_SCRIPT') {
      globalWin.__CONTEXTBRIDGE_CONTENT_LOADED__ = false;
      if (globalWin.__CONTEXTBRIDGE_OBSERVER__) {
        globalWin.__CONTEXTBRIDGE_OBSERVER__.disconnect();
        globalWin.__CONTEXTBRIDGE_OBSERVER__ = undefined;
      }
      sendResponse({ success: true, message: 'Content script reset. Reload page to re-initialize.' });
      return true;
    }

    return false;
  });
} else if (!isTopFrame) {
  console.log('[ContextBridge] Skipped injection in iframe:', window.location.href);
} else {
  console.log('[ContextBridge] Already loaded, skipping duplicate injection');
}