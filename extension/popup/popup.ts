import { BundleBuilder } from '../../src/core/bundle-builder';
import { serializeAicx } from '../../src/formats/index';
import { ImportParser } from '../../src/import/parser';
import { ClipboardManager } from '../../src/import/clipboard';
import { QRCodeGenerator } from '../../src/utils/qr';
import { Conversation } from '../../src/types/conversation';
import { ContextBundle } from '../../src/types/bundle';

// State variables
let currentConversation: Conversation | null = null;
let activeBundle: ContextBundle | null = null;
let activeTabId: number | null = null;
let activeAdapterName = 'AI Chat';

document.addEventListener('DOMContentLoaded', () => {
  initPopoutButton();
  initActionHero();
  initQuickTools();
  initQrModal();
  initDropzone();
  initMemoryPill();
  loadStoredBundle();
  inspectActiveTab();
});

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
 * Inspect active tab to detect current AI platform and extract full conversation
 */
function inspectActiveTab() {
  if (typeof chrome === 'undefined' || !chrome.tabs) return;

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = tabs[0];
    if (!activeTab || !activeTab.id) return;
    activeTabId = activeTab.id;

    const tryExtract = (canRetryInjection = true) => {
      chrome.tabs.sendMessage(
        activeTab.id!,
        { type: 'EXTRACT_CONVERSATION' },
        async (response) => {
          // If content script is not yet running in this tab, inject it on-the-fly and retry!
          if ((chrome.runtime.lastError || !response || !response.success) && canRetryInjection) {
            if (typeof chrome.scripting !== 'undefined' && chrome.scripting.executeScript) {
              try {
                await chrome.scripting.executeScript({
                  target: { tabId: activeTab.id! },
                  files: ['content/content.js'],
                });
                // Short wait to ensure listener is ready, then retry
                setTimeout(() => tryExtract(false), 120);
                return;
              } catch (err) {
                console.warn('[ContextBridge] Dynamic script injection failed:', err);
              }
            }
          }

          handleExtractionResponse(response, activeTab.url);
        }
      );
    };

    tryExtract(true);
  });
}

function handleExtractionResponse(response: any, tabUrl?: string) {
  const platformBadge = document.getElementById('platform-badge');
  const platformName = document.getElementById('platform-name');
  const titleEl = document.getElementById('conversation-title');
  const subtitleEl = document.getElementById('conversation-subtitle');
  const countTag = document.getElementById('msg-count-tag');
  const btnBundle = document.getElementById('btn-bundle-context') as HTMLButtonElement | null;
  const btnTransfer = document.getElementById('btn-transfer-chat') as HTMLButtonElement | null;

  if (!response || !response.success || !response.conversation) {
    let fallbackPlatform = 'AI Chat';
    if (tabUrl?.includes('chatgpt.com') || tabUrl?.includes('chat.openai.com')) fallbackPlatform = 'ChatGPT';
    else if (tabUrl?.includes('claude.ai')) fallbackPlatform = 'Claude';
    else if (tabUrl?.includes('gemini.google.com')) fallbackPlatform = 'Gemini';
    else if (tabUrl?.includes('deepseek.com')) fallbackPlatform = 'DeepSeek';
    else if (tabUrl?.includes('perplexity.ai')) fallbackPlatform = 'Perplexity';
    else if (tabUrl?.includes('copilot.microsoft')) fallbackPlatform = 'Copilot';
    else if (tabUrl?.includes('grok.com')) fallbackPlatform = 'Grok';
    else if (tabUrl?.includes('mistral.ai')) fallbackPlatform = 'Mistral';

    if (platformBadge && platformName) {
      platformBadge.className = 'platform-badge';
      platformName.textContent = fallbackPlatform;
    }
    if (titleEl) titleEl.textContent = 'Universal Context Bridge';
    if (subtitleEl) {
      subtitleEl.textContent = activeBundle
        ? 'Ready to transfer your context into this chat composer.'
        : 'Open any AI conversation to bundle complete context.';
    }
    if (countTag) countTag.textContent = '0 messages';

    if (btnBundle) btnBundle.disabled = true;
    if (activeBundle && btnTransfer) {
      btnTransfer.classList.add('glow-target');
    }
    return;
  }

  currentConversation = response.conversation;
  activeAdapterName = response.adapterName || 'AI Chat';
  const count = currentConversation?.messages?.length || 0;

  if (platformBadge && platformName) {
    platformBadge.className = 'platform-badge active';
    platformName.textContent = activeAdapterName;
  }

  if (titleEl) {
    titleEl.textContent = currentConversation?.title || `${activeAdapterName} Conversation`;
  }

  if (countTag) {
    countTag.textContent = `${count} ${count === 1 ? 'message' : 'messages'}`;
  }

  if (subtitleEl) {
    if (count > 0) {
      const attCount = currentConversation?.messages?.reduce(
        (sum, m) => sum + m.content.filter((b) => b.type === 'attachment').length,
        0
      ) || 0;
      const fileStr = attCount > 0 ? `, ${attCount} uploaded ${attCount === 1 ? 'file' : 'files'}` : '';
      subtitleEl.textContent = `Complete context ready: ${count} turns${fileStr} & working state.`;
    } else {
      subtitleEl.textContent = 'New chat detected — ready to transfer context here.';
    }
  }

  if (btnBundle) {
    btnBundle.disabled = count === 0;
  }

  if (count === 0 && activeBundle && btnTransfer) {
    btnTransfer.classList.add('glow-target');
  }
}

/**
 * Initializes the 2 primary actions:
 * 1. Bundle Complete Context
 * 2. Transfer to This Chat
 */
function initActionHero() {
  const btnBundle = document.getElementById('btn-bundle-context') as HTMLButtonElement | null;
  const btnTransfer = document.getElementById('btn-transfer-chat') as HTMLButtonElement | null;
  const bundleText = document.getElementById('bundle-btn-text');

  btnBundle?.addEventListener('click', async () => {
    if (!currentConversation || currentConversation.messages.length === 0) {
      showToast('No active conversation to bundle.', 'error');
      return;
    }

    try {
      showToast('Bundling complete context...', 'info');

      // Always bundle the COMPLETE context (100% of messages, code, decisions)
      const bundle = BundleBuilder.build(currentConversation, {
        exportMode: 'full',
        redactSecrets: true,
      });

      activeBundle = bundle;

      // Save to chrome.storage.local for cross-tab instant transfer
      if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
        chrome.storage.local.set({ cb_active_bundle: bundle });
      }

      // Auto-copy continuation prompt to clipboard
      await ClipboardManager.copyText(bundle.continuation.continuationPrompt, document);

      // Update UI state
      updateMemoryPillUI();
      if (bundleText) {
        bundleText.textContent = '✓ Complete Context Bundled!';
      }
      btnBundle.classList.add('bundled-success');
      btnTransfer?.classList.add('glow-target');

      showToast('Complete context bundled & copied to clipboard!', 'success');

      setTimeout(() => {
        if (bundleText) bundleText.textContent = 'Bundle Complete Context';
        btnBundle.classList.remove('bundled-success');
      }, 3500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Bundling error: ${msg}`, 'error');
    }
  });

  btnTransfer?.addEventListener('click', async () => {
    const targetBundle = activeBundle || (currentConversation ? BundleBuilder.build(currentConversation, { exportMode: 'full' }) : null);

    if (!targetBundle) {
      showToast('No context available to transfer. Bundle a chat first.', 'error');
      return;
    }

    const prompt = targetBundle.continuation.continuationPrompt;

    // Always copy to clipboard immediately so the user can also press Ctrl+V at any time!
    await ClipboardManager.copyText(prompt, document);

    if (!activeTabId) {
      showToast('Context copied to clipboard! Paste into your chat.', 'success');
      return;
    }

    const injected = await injectPromptIntoTab(activeTabId, prompt, activeAdapterName);

    if (injected) {
      showToast(`Injected into ${activeAdapterName}! Press Enter to send (or Ctrl+V).`, 'success');
    } else {
      showToast('Context ready in clipboard! Just press Ctrl+V in composer.', 'success');
    }
  });
}

/**
 * High-reliability composer injector that runs in page context (MAIN world)
 * to properly update Lexical/React (ChatGPT) and ProseMirror (Claude).
 */
async function injectPromptIntoTab(tabId: number, prompt: string, _adapterName: string): Promise<boolean> {
  // Strategy 1: Execute directly in the page context (MAIN world) using chrome.scripting
  if (typeof chrome !== 'undefined' && chrome.scripting && chrome.scripting.executeScript) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId },
        world: 'MAIN',
        func: (textToInject) => {
          const findComposer = () => {
            return (
              (document.querySelector('#prompt-textarea') as HTMLElement | null) ||
              (document.querySelector('textarea[data-id="root"]') as HTMLElement | null) ||
              (document.querySelector('div.ProseMirror[contenteditable="true"]') as HTMLElement | null) ||
              (document.querySelector('div.ql-editor[contenteditable="true"]') as HTMLElement | null) ||
              (document.querySelector('#chat-input') as HTMLElement | null) ||
              (document.querySelector('#chat-textarea') as HTMLElement | null) ||
              (document.querySelector('div[contenteditable="true"]') as HTMLElement | null) ||
              (document.querySelector('textarea:not([disabled])') as HTMLTextAreaElement | null)
            );
          };

          const composer = findComposer();
          if (!composer) return false;

          composer.focus();

          // A. Standard textarea
          if (composer.tagName.toLowerCase() === 'textarea' || composer.tagName.toLowerCase() === 'input') {
            const inputEl = composer as HTMLTextAreaElement | HTMLInputElement;
            const proto = (inputEl.constructor as any).prototype;
            const nativeSetter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
            if (nativeSetter) {
              nativeSetter.call(inputEl, textToInject);
            } else {
              inputEl.value = textToInject;
            }
            inputEl.dispatchEvent(new Event('input', { bubbles: true }));
            inputEl.dispatchEvent(new Event('change', { bubbles: true }));
            return true;
          }

          // B. Contenteditable (ChatGPT Lexical, Claude ProseMirror, Quill)
          let ok = false;

          // Step 1: Focus and select existing contents to clear
          try {
            const sel = window.getSelection();
            if (sel) {
              sel.removeAllRanges();
              const range = document.createRange();
              range.selectNodeContents(composer);
              sel.addRange(range);
            }
            if (document.execCommand) {
              document.execCommand('delete', false);
            }
          } catch {
            // Ignore
          }

          // Step 2: Try synthetic ClipboardEvent 'paste' with DataTransfer (Meta's Lexical and ProseMirror natively handle this)
          try {
            const dt = new DataTransfer();
            dt.setData('text/plain', textToInject);
            const pasteEvt = new ClipboardEvent('paste', {
              bubbles: true,
              cancelable: true,
              clipboardData: dt,
            });
            const target = composer.querySelector('p') || composer;
            target.dispatchEvent(pasteEvt);
            if (composer.textContent && composer.textContent.trim().length > 0 && !composer.textContent.includes('Ask ChatGPT')) {
              ok = true;
            }
          } catch {
            ok = false;
          }

          // Step 3: Line-by-line native execCommand so Lexical / ProseMirror mutation observer registers all blocks
          if (!ok && document.execCommand) {
            try {
              const lines = textToInject.split('\n');
              for (let i = 0; i < lines.length; i++) {
                if (i > 0) {
                  document.execCommand('insertParagraph', false);
                }
                if (lines[i]) {
                  document.execCommand('insertText', false, lines[i]);
                }
              }
              if (composer.textContent && composer.textContent.trim().length > 0 && !composer.textContent.includes('Ask ChatGPT')) {
                ok = true;
              }
            } catch {
              ok = false;
            }
          }

          // Step 4: Fallback paragraph injection if execCommand did not populate
          if (!ok || !composer.textContent?.trim() || composer.textContent.includes('Ask ChatGPT')) {
            composer.innerHTML = '';
            const lines = textToInject.split('\n');
            lines.forEach((line) => {
              const p = document.createElement('p');
              if (!line.trim()) {
                p.innerHTML = '<br>';
              } else {
                p.textContent = line;
              }
              composer.appendChild(p);
            });
            ok = true;
          }

          // Step 5: Dispatch beforeinput, input, and change events so React/Lexical synchronize state
          try {
            const dt = new DataTransfer();
            dt.setData('text/plain', textToInject);
            const beforeInputEvt = new InputEvent('beforeinput', {
              bubbles: true,
              cancelable: true,
              inputType: 'insertFromPaste',
              dataTransfer: dt,
            });
            composer.dispatchEvent(beforeInputEvt);
          } catch {}

          composer.dispatchEvent(new Event('input', { bubbles: true }));
          composer.dispatchEvent(new Event('change', { bubbles: true }));

          // Step 6: Un-disable and activate all send buttons
          const sendSelectors = [
            'button[data-testid="send-button"]',
            'button[data-testid="fruitjuice-send-button"]',
            'button[aria-label*="Send"]',
            'button[aria-label*="Submit"]',
            'button[data-testid*="send"]',
            'form button:last-of-type',
            'fieldset button:last-of-type',
          ];
          const activateSend = () => {
            sendSelectors.forEach((sel) => {
              const btn = document.querySelector(sel) as HTMLButtonElement | null;
              if (btn) {
                btn.disabled = false;
                btn.removeAttribute('disabled');
                btn.classList.remove('opacity-50', 'disabled');
              }
            });
          };

          activateSend();
          setTimeout(activateSend, 50);
          setTimeout(activateSend, 150);
          setTimeout(activateSend, 350);

          return ok;
        },
        args: [prompt],
      });

      if (results && results[0]?.result) {
        return true;
      }
    } catch (err) {
      console.warn('[ContextBridge] Main world execution fallback:', err);
    }
  }

  // Strategy 2: Fallback to content script message
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, { type: 'INJECT_PROMPT', prompt }, (res) => {
      if (chrome.runtime.lastError || !res?.success) {
        resolve(false);
      } else {
        resolve(true);
      }
    });
  });
}

/**
 * Initializes quick tools: Mobile QR, Native Share, Copy, Save
 */
function initQuickTools() {
  const btnQr = document.getElementById('btn-device-transfer');
  const btnShare = document.getElementById('btn-native-share');
  const btnCopy = document.getElementById('btn-copy-clipboard');
  const btnSave = document.getElementById('btn-save-bundle');

  btnQr?.addEventListener('click', () => {
    openQrModal();
  });

  btnShare?.addEventListener('click', async () => {
    const bundle = getEffectiveBundle();
    if (!bundle) {
      showToast('Bundle context first to share.', 'error');
      return;
    }

    const title = bundle.conversation.title || 'AI Context';
    const text = bundle.continuation.continuationPrompt;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `ContextBridge: ${title}`,
          text,
        });
        showToast('Shared successfully!', 'success');
      } catch (err) {
        // User cancelled share or error
        console.log('Share dismissed:', err);
      }
    } else {
      await ClipboardManager.copyText(text, document);
      showToast('Native share unsupported on this device. Context copied to clipboard!', 'info');
    }
  });

  btnCopy?.addEventListener('click', async () => {
    const bundle = getEffectiveBundle();
    if (!bundle) {
      showToast('No context available to copy.', 'error');
      return;
    }

    const ok = await ClipboardManager.copyText(bundle.continuation.continuationPrompt, document);
    if (ok) {
      showToast('Continuation prompt copied to clipboard!', 'success');
    } else {
      showToast('Failed to copy to clipboard.', 'error');
    }
  });

  btnSave?.addEventListener('click', () => {
    const bundle = getEffectiveBundle();
    if (!bundle) {
      showToast('No context available to save.', 'error');
      return;
    }

    try {
      const content = serializeAicx(bundle);
      const safeTitle = (bundle.conversation.title || 'context')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '_')
        .slice(0, 30);
      const filename = `${safeTitle}.aicx`;

      chrome.runtime.sendMessage(
        {
          type: 'DOWNLOAD_FILE',
          filename,
          content,
          mimeType: 'application/json',
        },
        (res) => {
          if (res?.success) {
            showToast(`Saved ${filename}!`, 'success');
          } else {
            showToast('Download failed.', 'error');
          }
        }
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      showToast(`Save error: ${msg}`, 'error');
    }
  });
}

/**
 * QR Code Modal for Instant Cross-Device Transfer
 */
let qrMode: 'link' | 'text' = 'link';

function initQrModal() {
  const qrModal = document.getElementById('qr-modal');
  const btnClose = document.getElementById('btn-close-qr');
  const btnQrCopy = document.getElementById('btn-qr-copy');
  const btnQrShare = document.getElementById('btn-qr-share');
  const btnTabLink = document.getElementById('btn-qr-tab-link');
  const btnTabText = document.getElementById('btn-qr-tab-text');

  btnClose?.addEventListener('click', () => {
    qrModal?.classList.add('hidden');
  });

  btnTabLink?.addEventListener('click', () => {
    qrMode = 'link';
    btnTabLink.classList.add('active');
    btnTabText?.classList.remove('active');
    renderQrCode();
  });

  btnTabText?.addEventListener('click', () => {
    qrMode = 'text';
    btnTabText.classList.add('active');
    btnTabLink?.classList.remove('active');
    renderQrCode();
  });

  btnQrCopy?.addEventListener('click', async () => {
    const bundle = getEffectiveBundle();
    if (!bundle) return;
    const ok = await ClipboardManager.copyText(bundle.continuation.continuationPrompt, document);
    if (ok) {
      showToast('Context copied to clipboard!', 'success');
    }
  });

  btnQrShare?.addEventListener('click', async () => {
    const bundle = getEffectiveBundle();
    if (!bundle) return;
    const title = bundle.conversation.title || 'AI Context';
    const text = bundle.continuation.continuationPrompt;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `ContextBridge: ${title}`,
          text,
        });
        showToast('Shared successfully!', 'success');
      } catch (err) {
        console.log('Share dismissed:', err);
      }
    } else {
      await ClipboardManager.copyText(text, document);
      showToast('Context copied to clipboard! (AirDrop or send to mobile)', 'info');
    }
  });
}

function openQrModal() {
  const bundle = getEffectiveBundle();
  if (!bundle) {
    showToast('Open an active chat or load a .aicx bundle to generate QR code.', 'error');
    return;
  }

  const qrModal = document.getElementById('qr-modal');
  if (!qrModal) return;

  renderQrCode();
  qrModal.classList.remove('hidden');
}

function renderQrCode() {
  const bundle = getEffectiveBundle();
  if (!bundle) return;

  const qrBox = document.getElementById('qr-display-box');
  const descEl = document.getElementById('qr-desc-text');
  if (!qrBox) return;

  try {
    const title = bundle.conversation.title || 'Ongoing Task';
    const resume = bundle.continuation.resumePoint || 'Continue from latest state';
    const decisions = (bundle.context.decisions || []).slice(0, 2).join('; ');

    const compactText = [
      `[ContextBridge] ${title}`,
      `Resume: ${resume}`,
      decisions ? `Decisions: ${decisions}` : '',
      `Continue immediately from this state.`
    ].filter(Boolean).join('\n');

    let qrPayload = '';
    if (qrMode === 'link') {
      qrPayload = `https://chatgpt.com/?q=${encodeURIComponent(compactText)}`;
      if (descEl) descEl.textContent = 'Scan with your phone camera to open ChatGPT with this context:';
    } else {
      qrPayload = compactText;
      if (descEl) descEl.textContent = 'Scan with your phone or camera to copy this text context:';
    }

    const svg = QRCodeGenerator.generateSvg(qrPayload, 4, 2);
    qrBox.innerHTML = svg;
  } catch (err) {
    console.error('QR generation error:', err);
    showToast('Could not generate QR code.', 'error');
  }
}

/**
 * Drag and drop / file input for loading bundles
 */
function initDropzone() {
  const dropzone = document.getElementById('import-dropzone');
  const fileInput = document.getElementById('file-input') as HTMLInputElement | null;

  dropzone?.addEventListener('click', () => fileInput?.click());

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
    const file = e.dataTransfer?.files[0];
    if (file) handleBundleFile(file);
  });

  fileInput?.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) handleBundleFile(file);
  });
}

function handleBundleFile(file: File) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const text = e.target?.result as string;
    const parsed = ImportParser.parse(text);

    if (!parsed.success || !parsed.bundle) {
      showToast(parsed.error || 'Invalid .aicx bundle file.', 'error');
      return;
    }

    activeBundle = parsed.bundle;
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.set({ cb_active_bundle: activeBundle });
    }

    updateMemoryPillUI();
    const btnTransfer = document.getElementById('btn-transfer-chat');
    btnTransfer?.classList.add('glow-target');

    showToast('Bundle loaded! Click "Transfer to This Chat" to resume.', 'success');
  };
  reader.readAsText(file);
}

/**
 * Active Memory Pill UI and Clear handler
 */
function initMemoryPill() {
  const btnClear = document.getElementById('btn-clear-memory');
  btnClear?.addEventListener('click', () => {
    activeBundle = null;
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.remove('cb_active_bundle');
    }
    updateMemoryPillUI();
    showToast('Active context cleared.', 'info');
  });
}

function updateMemoryPillUI() {
  const memoryPill = document.getElementById('memory-pill');
  const memoryTitle = document.getElementById('memory-title');

  if (!activeBundle) {
    memoryPill?.classList.add('hidden');
    return;
  }

  if (memoryTitle) {
    const title = activeBundle.conversation.title || 'Ongoing Chat';
    const msgCount = activeBundle.conversation.messages.length;
    memoryTitle.textContent = `${title} (${msgCount} msgs)`;
  }

  memoryPill?.classList.remove('hidden');
}

function getEffectiveBundle(): ContextBundle | null {
  if (activeBundle) return activeBundle;
  if (currentConversation && currentConversation.messages.length > 0) {
    return BundleBuilder.build(currentConversation, {
      exportMode: 'full',
      redactSecrets: true,
    });
  }
  return null;
}

/**
 * Toast notifications
 */
function showToast(message: string, type: 'success' | 'error' | 'info') {
  const banner = document.getElementById('status-banner');
  const msgEl = document.getElementById('status-msg');
  const iconWrap = document.getElementById('status-icon-wrap');

  if (!banner || !msgEl || !iconWrap) return;

  banner.className = `toast-banner ${type}`;
  msgEl.textContent = message;

  if (type === 'success') {
    iconWrap.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
        <path d="M20 6L9 17l-5-5"/>
      </svg>
    `;
  } else if (type === 'error') {
    iconWrap.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"/>
        <line x1="12" y1="8" x2="12" y2="12"/>
        <line x1="12" y1="16" x2="12.01" y2="16"/>
      </svg>
    `;
  } else {
    iconWrap.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"/>
        <line x1="12" y1="16" x2="12" y2="12"/>
        <line x1="12" y1="8" x2="12.01" y2="8"/>
      </svg>
    `;
  }

  banner.classList.remove('hidden');
  setTimeout(() => {
    banner.classList.add('hidden');
  }, 4000);
}
