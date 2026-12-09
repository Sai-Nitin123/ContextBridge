import { BundleBuilder } from '../../src/core/bundle-builder';
import { serializeAicx } from '../../src/formats/index';
import { ImportParser } from '../../src/import/parser';
import { ClipboardManager } from '../../src/import/clipboard';
import { QRCodeGenerator } from '../../src/utils/qr';
import { Conversation } from '../../src/types/conversation';
import { ContextBundle } from '../../src/types/bundle';

interface ExtractionResponse {
  success: boolean;
  conversation?: Conversation;
  adapterId?: string;
  adapterName?: string;
  error?: string;
}

// State variables
let currentConversation: Conversation | null = null;
let activeBundle: ContextBundle | null = null;
let activeTabId: number | null = null;
let activeTabUrl: string | undefined = undefined;
let activeAdapterName = 'AI Chat';
let qrMode: 'link' | 'text' = 'link';
let statusTimer: ReturnType<typeof setTimeout> | null = null;

document.addEventListener('DOMContentLoaded', () => {
  initPopoutButton();
  initActionHero();
  initQuickTools();
  initQrModal();
  initDropzone();
  initMemoryPill();
  loadStoredBundle();
  inspectActiveTab();
  registerTabListeners();
  initRescanButton();
});

/**
 * Keep Side Panel / Popout synced when user switches tabs or navigates in ChatGPT SPA
 * ALSO listen for CONVERSATION_UPDATED from MutationObserver
 */
function registerTabListeners() {
  if (typeof chrome === 'undefined' || !chrome.tabs) return;

  chrome.tabs.onActivated?.addListener(() => {
    inspectActiveTab();
  });

  chrome.tabs.onUpdated?.addListener((tabId, changeInfo) => {
    if (tabId === activeTabId && (changeInfo.status === 'complete' || changeInfo.url)) {
      inspectActiveTab();
    }
  });

  // Listen for passive updates from content script's MutationObserver
  chrome.runtime.onMessage.addListener((request) => {
    if (request.type === 'CONVERSATION_UPDATED' && request.url === activeTabUrl) {
      console.log('[ContextBridge] Received CONVERSATION_UPDATED, re-extracting...');
      currentConversation = null; // Force fresh extraction
      if (activeTabId !== null) {
        extractFromTab(activeTabId, activeTabUrl).then((res) => {
          if (res) handleExtractionResponse(res, activeTabUrl);
        });
      }
    }
  });
}

/**
 * Manual re-scan: force re-extraction AND force content script re-injection
 */
function initRescanButton() {
  const btnRescan = document.getElementById('btn-rescan');
  if (!btnRescan) return;

  btnRescan.addEventListener('click', async () => {
    if (!activeTabId) {
      showStatus('No active tab to re-scan.', 'error');
      return;
    }

    // 1. Reset content script state on the page (forces fresh extraction)
    try {
      await chrome.tabs.sendMessage(activeTabId, { type: 'RESET_CONTENT_SCRIPT' }, { frameId: 0 });
    } catch {
      // Ignore if content script not there
    }

    // 2. Re-inject content script via scripting API (guaranteed fresh)
    if (typeof chrome.scripting !== 'undefined' && chrome.scripting.executeScript) {
      try {
        await chrome.scripting.executeScript({
          target: { tabId: activeTabId, frameIds: [0] },
          files: ['content/content.js'],
        });
        console.log('[ContextBridge] Content script force re-injected via scripting API');
      } catch (err) {
        console.warn('[ContextBridge] Force re-inject failed:', err);
      }
    }

    // 3. Wait for injection to settle, then extract
    await new Promise((r) => setTimeout(r, 500));
    
    currentConversation = null;
    const res = await extractFromTab(activeTabId, activeTabUrl);
    handleExtractionResponse(res, activeTabUrl);

    if (res?.success && res.conversation && res.conversation.messages.length > 0) {
      showStatus(`Re-scanned: ${res.conversation.messages.length} messages found.`, 'success');
    } else if (res?.success) {
      showStatus('Re-scan complete — no messages found yet. Try again in a few seconds.', 'info');
    } else {
      showStatus('Re-scan failed — content script may not be running on this tab.', 'error');
    }
  });
}

/**
 * Loads previously bundled context from local storage if available
 */
function loadStoredBundle() {
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.get(['cb_active_bundle'], (res) => {
      if (res?.cb_active_bundle) {
        activeBundle = res.cb_active_bundle as ContextBundle;
        updateMemoryPillUI();
      }
    });
  }
}

/**
 * Initializes full-page / tablet responsive popout
 */
function initPopoutButton() {
  const btnPopout = document.getElementById('btn-popout');
  btnPopout?.addEventListener('click', () => {
    if (typeof chrome !== 'undefined' && chrome.tabs && chrome.runtime) {
      const url = chrome.runtime.getURL('popup/index.html');
      chrome.tabs.create({ url });
    }
  });
}

/**
 * Send message to top frame (frameId: 0) so hidden iframes never intercept sendResponse
 */
function sendMessageToTopFrame<T = ExtractionResponse>(
  tabId: number,
  payload: unknown
): Promise<{ response: T | undefined; lastError?: string }> {
  return new Promise((resolve) => {
    try {
      chrome.tabs.sendMessage(tabId, payload, { frameId: 0 }, (response: T) => {
        if (chrome.runtime.lastError) {
          resolve({ response: undefined, lastError: chrome.runtime.lastError.message });
        } else {
          resolve({ response });
        }
      });
    } catch {
      // Fallback if frameId option isn't accepted in a given browser environment
      chrome.tabs.sendMessage(tabId, payload, (response: T) => {
        if (chrome.runtime.lastError) {
          resolve({ response: undefined, lastError: chrome.runtime.lastError.message });
        } else {
          resolve({ response });
        }
      });
    }
  });
}

/**
 * Extract conversation from the active tab, injecting content.js on-the-fly if needed
 */
async function extractFromTab(tabId: number, tabUrl?: string): Promise<ExtractionResponse | undefined> {
  const isRestrictedUrl =
    !tabUrl ||
    tabUrl.startsWith('chrome://') ||
    tabUrl.startsWith('edge://') ||
    tabUrl.startsWith('about:') ||
    tabUrl.startsWith('chrome-extension://');

  if (isRestrictedUrl) {
    return undefined;
  }

  let injectedOnce = false;

  for (let attempt = 0; attempt < 4; attempt++) {
    const { response, lastError } = await sendMessageToTopFrame<ExtractionResponse>(tabId, {
      type: 'EXTRACT_CONVERSATION',
    });

    if (response && response.success) {
      const msgCount = response.conversation?.messages?.length ?? 0;
      console.log('[Popup] Extraction attempt', attempt + 1, ':', msgCount, 'messages');
      
      if (msgCount > 0 || attempt === 3) {
        return response;
      }
      // ChatGPT SPA may still be hydrating DOM turns — wait briefly and re-query
      await new Promise((r) => setTimeout(r, 500));
      continue;
    }

    // Content script not running in this tab yet — inject into top frame and retry with backoff
    if ((lastError || !response) && !injectedOnce) {
      if (typeof chrome.scripting !== 'undefined' && chrome.scripting.executeScript) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId, frameIds: [0] },
            files: ['content/content.js'],
          });
          injectedOnce = true;
          console.log('[Popup] Content script injected via scripting API');
        } catch (err) {
          console.warn('[Popup] Dynamic script injection failed:', err);
          return response;
        }
      }
    }

    const delay = 300 * Math.pow(2, attempt);
    await new Promise((r) => setTimeout(r, delay));
  }

  return undefined;
}

/**
 * Inspect active tab to detect current AI platform and extract full conversation
 */
function inspectActiveTab() {
  if (typeof chrome === 'undefined' || !chrome.tabs) return;

  chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
    const activeTab = tabs[0];
    if (!activeTab || !activeTab.id) return;
    activeTabId = activeTab.id;
    activeTabUrl = activeTab.url;

    const response = await extractFromTab(activeTab.id, activeTab.url);
    handleExtractionResponse(response, activeTab.url);
  });
}

function handleExtractionResponse(response?: ExtractionResponse, tabUrl?: string) {
  const badge = document.getElementById('platform-badge');
  const platformNameEl = document.getElementById('platform-name');
  const originLabel = document.getElementById('thread-origin-label');
  const msgCountTag = document.getElementById('msg-count-tag');
  const titleEl = document.getElementById('conversation-title');
  const subtitleEl = document.getElementById('conversation-subtitle');

  if (!response || !response.success || !response.conversation) {
    currentConversation = null;
    badge?.classList.remove('active');
    if (platformNameEl) platformNameEl.textContent = 'No AI Chat';
    if (originLabel) originLabel.textContent = 'STANDBY';
    if (msgCountTag) msgCountTag.textContent = '0 messages';
    if (titleEl) {
      titleEl.textContent = tabUrl?.includes('chatgpt.com')
        ? 'ChatGPT detected — open a chat thread'
        : 'Open any AI conversation';
    }
    if (subtitleEl) {
      subtitleEl.textContent = response?.error
        ? response.error
        : 'Visit ChatGPT, Claude, Gemini, DeepSeek, or Copilot to bundle context.';
    }
    return;
  }

  currentConversation = response.conversation;
  activeAdapterName = response.adapterName || currentConversation.platform || 'AI Chat';
  const count = currentConversation.messages.length;

  badge?.classList.add('active');
  if (platformNameEl) platformNameEl.textContent = activeAdapterName;
  if (originLabel) originLabel.textContent = `${activeAdapterName.toUpperCase()} THREAD`;
  if (msgCountTag) msgCountTag.textContent = `${count} ${count === 1 ? 'message' : 'messages'}`;
  if (titleEl) titleEl.textContent = currentConversation.title || `${activeAdapterName} Conversation`;

  if (subtitleEl) {
    if (count > 0) {
      subtitleEl.textContent = `Ready to bundle ${count} messages with code & decisions preserved`;
    } else {
      subtitleEl.textContent = activeBundle
        ? `Ready to inject "${activeBundle.conversation.title}" into this ${activeAdapterName} chat`
        : 'No messages in thread yet — send or open a conversation';
    }
  }
}

/**
 * Ensures we have a live conversation (re-extracting on demand if initial scan happened mid-hydration)
 */
async function ensureConversation(): Promise<Conversation | null> {
  if (currentConversation && currentConversation.messages.length > 0) {
    return currentConversation;
  }

  if (typeof chrome !== 'undefined' && chrome.tabs && activeTabId !== null) {
    const res = await extractFromTab(activeTabId, activeTabUrl);
    if (res) {
      handleExtractionResponse(res, activeTabUrl);
    }
  }

  if (currentConversation && currentConversation.messages.length > 0) {
    return currentConversation;
  }

  return null;
}

/**
 * Builds and persists a ContextBundle from the active conversation
 */
async function buildAndStoreBundle(): Promise<ContextBundle | null> {
  const conv = await ensureConversation();
  if (!conv) {
    showStatus('No messages found in active chat yet. Open a conversation first.', 'error');
    return null;
  }

  const bundle = BundleBuilder.build(conv, {
    exportMode: 'full',
    generatorVersion: '0.2.0',
    sourceUrl: conv.url || activeTabUrl,
    redactSecrets: true,
  });

  activeBundle = bundle;
  if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
    chrome.storage.local.set({ cb_active_bundle: bundle });
  }

  updateMemoryPillUI();
  return bundle;
}

function initActionHero() {
  const btnBundle = document.getElementById('btn-bundle-context');
  const bundleBtnText = document.getElementById('bundle-btn-text');
  const btnTransfer = document.getElementById('btn-transfer-chat');

  btnBundle?.addEventListener('click', async () => {
    const bundle = await buildAndStoreBundle();
    if (!bundle) return;

    btnBundle.classList.add('bundled-success');
    if (bundleBtnText) {
      bundleBtnText.textContent = `Bundled ${bundle.conversation.messages.length} Messages`;
    }

    const redactedCount = bundle.security?.secretsDetectedCount || 0;
    const securityNote = redactedCount > 0 ? ` (${redactedCount} secret(s) redacted)` : '';
    showStatus(`Context bundled from ${activeAdapterName}!${securityNote}`, 'success');
  });

  btnTransfer?.addEventListener('click', async () => {
    let bundle = activeBundle;
    if (!bundle) {
      bundle = await buildAndStoreBundle();
      if (!bundle) return;
    }

    const prompt = bundle.continuation.continuationPrompt;
    if (!prompt) {
      showStatus('Bundle has no continuation prompt to inject.', 'error');
      return;
    }

    if (typeof chrome === 'undefined' || !chrome.tabs || activeTabId === null) {
      const copied = await ClipboardManager.copyText(prompt);
      showStatus(
        copied ? 'Copied continuation prompt to clipboard!' : 'Unable to access active tab.',
        copied ? 'success' : 'error'
      );
      return;
    }

    // 1. Try content script injection
    const { response } = await sendMessageToTopFrame<{ success: boolean; error?: string }>(activeTabId, {
      type: 'INJECT_PROMPT',
      prompt,
    });

    if (response?.success) {
      showStatus(`Context injected into ${activeAdapterName} composer!`, 'success');
      return;
    }

    // 2. Fallback: execute direct DOM injection via chrome.scripting
    if (typeof chrome.scripting !== 'undefined' && chrome.scripting.executeScript) {
      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: activeTabId, frameIds: [0] },
          func: (textToInject: string) => {
            const findComposer = (): HTMLElement | null => {
              return (
                (document.querySelector('#prompt-textarea') as HTMLElement | null) ||
                (document.querySelector('.ProseMirror[contenteditable="true"]') as HTMLElement | null) ||
                (document.querySelector('.ql-editor[contenteditable="true"]') as HTMLElement | null) ||
                (document.querySelector('div[contenteditable="true"]') as HTMLElement | null) ||
                (document.querySelector('textarea') as HTMLElement | null)
              );
            };

            const inputEl = findComposer();
            if (!inputEl) return false;

            try {
              inputEl.focus();
            } catch {
              // Ignore focus failure
            }

            if (inputEl.tagName.toLowerCase() === 'textarea') {
              const proto = (inputEl.constructor as { prototype: HTMLTextAreaElement }).prototype;
              const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
              if (setter) {
                setter.call(inputEl, textToInject);
              } else {
                (inputEl as HTMLTextAreaElement).value = textToInject;
              }
              inputEl.dispatchEvent(new Event('input', { bubbles: true }));
              inputEl.dispatchEvent(new Event('change', { bubbles: true }));
            } else {
              inputEl.textContent = textToInject;
              inputEl.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: textToInject }));
              inputEl.dispatchEvent(new Event('change', { bubbles: true }));
            }

            const activateSend = () => {
              const btn = document.querySelector(
                'button[data-testid="send-button"], button[data-testid="fruitjuice-send-button"], button[aria-label*="Send"]'
              ) as HTMLButtonElement | null;
              if (btn) {
                btn.disabled = false;
                btn.removeAttribute('disabled');
              }
            };
            activateSend();
            setTimeout(activateSend, 100);
            return true;
          },
          args: [prompt],
        });

        if (results?.[0]?.result) {
          showStatus(`Context injected into ${activeAdapterName} composer!`, 'success');
          return;
        }
      } catch (err) {
        console.warn('[ContextBridge] Scripting injection fallback failed:', err);
      }
    }

    // 3. Universal Clipboard fallback
    const copied = await ClipboardManager.copyText(prompt);
    showStatus(
      copied
        ? 'Composer not ready — copied prompt to clipboard! Paste with Ctrl+V.'
        : 'Failed to inject or copy prompt.',
      copied ? 'info' : 'error'
    );
  });
}

function initQuickTools() {
  const btnQr = document.getElementById('btn-device-transfer');
  const btnShare = document.getElementById('btn-native-share');
  const btnCopy = document.getElementById('btn-copy-clipboard');
  const btnSave = document.getElementById('btn-save-bundle');

  btnQr?.addEventListener('click', async () => {
    const bundle = activeBundle || (await buildAndStoreBundle());
    if (!bundle) return;
    openQrModal(bundle);
  });

  btnShare?.addEventListener('click', async () => {
    const bundle = activeBundle || (await buildAndStoreBundle());
    if (!bundle) return;

    const text = bundle.continuation.continuationPrompt;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `ContextBridge: ${bundle.conversation.title}`,
          text,
        });
        showStatus('Shared context successfully!', 'success');
        return;
      } catch {
        // User cancelled or share unsupported — fallback to clipboard
      }
    }

    const copied = await ClipboardManager.copyText(text);
    showStatus(
      copied ? 'Copied context to clipboard for sharing!' : 'Share failed.',
      copied ? 'success' : 'error'
    );
  });

  btnCopy?.addEventListener('click', async () => {
    const bundle = activeBundle || (await buildAndStoreBundle());
    if (!bundle) return;

    const copied = await ClipboardManager.copyText(bundle.continuation.continuationPrompt);
    showStatus(
      copied ? 'Continuation prompt copied to clipboard!' : 'Clipboard copy failed.',
      copied ? 'success' : 'error'
    );
  });

  btnSave?.addEventListener('click', async () => {
    const bundle = activeBundle || (await buildAndStoreBundle());
    if (!bundle) return;

    const content = serializeAicx(bundle, true);
    const slug = (bundle.conversation.title || 'context')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40);
    const filename = `${slug || 'contextbridge'}.aicx`;

    if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
      chrome.runtime.sendMessage(
        {
          type: 'DOWNLOAD_FILE',
          filename,
          content,
          mimeType: 'application/json',
        },
        (res) => {
          if (chrome.runtime.lastError || !res?.success) {
            triggerBlobDownload(filename, content);
          } else {
            showStatus(`Saved ${filename}`, 'success');
          }
        }
      );
    } else {
      triggerBlobDownload(filename, content);
    }
  });
}

function triggerBlobDownload(filename: string, content: string) {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showStatus(`Saved ${filename}`, 'success');
}

function initQrModal() {
  const modal = document.getElementById('qr-modal');
  const btnClose = document.getElementById('btn-close-qr');
  const btnTabLink = document.getElementById('btn-qr-tab-link');
  const btnTabText = document.getElementById('btn-qr-tab-text');
  const btnQrCopy = document.getElementById('btn-qr-copy');
  const btnQrShare = document.getElementById('btn-qr-share');

  btnClose?.addEventListener('click', () => modal?.classList.add('hidden'));

  btnTabLink?.addEventListener('click', () => {
    qrMode = 'link';
    btnTabLink.classList.add('active');
    btnTabText?.classList.remove('active');
    if (activeBundle) renderQrCode(activeBundle);
  });

  btnTabText?.addEventListener('click', () => {
    qrMode = 'text';
    btnTabText.classList.add('active');
    btnTabLink?.classList.remove('active');
    if (activeBundle) renderQrCode(activeBundle);
  });

  btnQrCopy?.addEventListener('click', async () => {
    if (!activeBundle) return;
    const copied = await ClipboardManager.copyText(activeBundle.continuation.continuationPrompt);
    showStatus(copied ? 'Copied full context prompt!' : 'Copy failed.', copied ? 'success' : 'error');
  });

  btnQrShare?.addEventListener('click', async () => {
    if (!activeBundle) return;
    const text = activeBundle.continuation.continuationPrompt;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: activeBundle.conversation.title, text });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await ClipboardManager.copyText(text);
    showStatus('Copied context to clipboard for sharing!', 'info');
  });
}

function openQrModal(bundle: ContextBundle) {
  const modal = document.getElementById('qr-modal');
  modal?.classList.remove('hidden');
  renderQrCode(bundle);
}

function renderQrCode(bundle: ContextBundle) {
  const displayBox = document.getElementById('qr-display-box');
  const descEl = document.getElementById('qr-desc-text');
  if (!displayBox) return;

  const compactSummary = [
    `[ContextBridge] ${bundle.conversation.title}`,
    bundle.context.goal ? `Goal: ${bundle.context.goal.slice(0, 80)}` : '',
    bundle.continuation.resumePoint ? `Resume: ${bundle.continuation.resumePoint.slice(0, 90)}` : '',
  ]
    .filter(Boolean)
    .join(' | ')
    .slice(0, 210);

  let payload = compactSummary;
  if (qrMode === 'link') {
    payload = `https://chatgpt.com/?q=${encodeURIComponent(compactSummary.slice(0, 140))}`;
    if (descEl) {
      descEl.textContent = 'Scan with your phone camera to open ChatGPT with this context:';
    }
  } else {
    if (descEl) {
      descEl.textContent = 'Scan to capture compact project summary directly as text:';
    }
  }

  displayBox.innerHTML = QRCodeGenerator.generateSvg(payload, 5, 2);
}

function initDropzone() {
  const dropzone = document.getElementById('import-dropzone');
  const fileInput = document.getElementById('file-input') as HTMLInputElement | null;

  const handleFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const parsed = ImportParser.parse(text);
      if (!parsed.success || !parsed.bundle) {
        showStatus(parsed.error || 'Invalid .aicx bundle file.', 'error');
        return;
      }
      activeBundle = parsed.bundle;
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ cb_active_bundle: activeBundle });
      }
      updateMemoryPillUI();
      showStatus(`Loaded "${parsed.preview?.title || 'Context'}" (${parsed.preview?.messageCount || 0} msgs)`, 'success');
    };
    reader.readAsText(file);
  };

  dropzone?.addEventListener('click', () => fileInput?.click());

  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) handleFile(file);
    fileInput.value = '';
  });

  dropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });

  dropzone?.addEventListener('dragleave', () => {
    dropzone.classList.remove('dragover');
  });

  dropzone?.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) handleFile(file);
  });
}

function initMemoryPill() {
  const btnClear = document.getElementById('btn-clear-memory');
  btnClear?.addEventListener('click', () => {
    activeBundle = null;
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.remove(['cb_active_bundle']);
    }
    updateMemoryPillUI();
    showStatus('Cleared stored context.', 'info');
  });
}

function updateMemoryPillUI() {
  const pill = document.getElementById('memory-pill');
  const titleEl = document.getElementById('memory-title');
  const btnTransfer = document.getElementById('btn-transfer-chat');

  if (activeBundle) {
    pill?.classList.remove('hidden');
    if (titleEl) {
      titleEl.textContent = activeBundle.conversation.title || 'Loaded Context';
    }
    btnTransfer?.classList.add('glow-target');
  } else {
    pill?.classList.add('hidden');
    btnTransfer?.classList.remove('glow-target');
  }
}

function showStatus(message: string, type: 'success' | 'error' | 'info' = 'info') {
  const banner = document.getElementById('status-banner');
  const msgEl = document.getElementById('status-msg');
  if (!banner || !msgEl) return;

  banner.classList.remove('hidden', 'success', 'error', 'info');
  banner.classList.add(type);
  msgEl.textContent = message;

  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    banner.classList.add('hidden');
  }, 4000);
}