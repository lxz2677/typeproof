import type { EditorSubmitEvent, SiteAdapter } from './types';

const X_HOSTS = new Set([
  'x.com',
  'www.x.com',
  'mobile.x.com',
  'twitter.com',
  'www.twitter.com',
  'mobile.twitter.com',
]);

const TWEET_EDITOR_TESTID_SELECTOR = '[data-testid^="tweetTextarea_"]';
const EXCLUDED_CONTAINER_SELECTOR =
  '[data-testid="dmComposerTextInput"], [data-testid="SearchBox_Search_Input"]';
const SUBMIT_BUTTON_SELECTOR =
  '[data-testid="tweetButton"], [data-testid="tweetButtonInline"]';

function asElement(target: EventTarget | null): Element | null {
  if (!target || typeof target !== 'object') return null;
  if ('nodeType' in target) {
    const node = target as Node;
    if (node.nodeType === 1) return node as Element;
    if (node.nodeType === 3) return node.parentElement;
  }
  return null;
}

function resolveEditableInside(container: Element): HTMLElement | null {
  if (container.getAttribute('contenteditable') === 'true') {
    return container as HTMLElement;
  }
  const inner = container.querySelector('[contenteditable="true"]');
  return inner ? (inner as HTMLElement) : null;
}

function isDisabledButton(button: Element): boolean {
  if (button.hasAttribute('disabled')) return true;
  if (button.getAttribute('aria-disabled') === 'true') return true;
  return false;
}

function findEditorNearButton(button: Element): HTMLElement | null {
  let cursor: Element | null = button.parentElement;
  for (let depth = 0; depth < 12 && cursor; depth += 1) {
    const candidates = cursor.querySelectorAll(TWEET_EDITOR_TESTID_SELECTOR);
    if (candidates.length > 0) {
      // Pick the last non-empty editor in the composer container, or the first one
      let fallback: HTMLElement | null = null;
      for (const node of Array.from(candidates)) {
        const editable = resolveEditableInside(node);
        if (!editable) continue;
        if (!fallback) fallback = editable;
        if (XAdapter.readPlainText(editable).length > 0) {
          return editable;
        }
      }
      return fallback;
    }
    if (cursor.getAttribute('role') === 'dialog') break;
    cursor = cursor.parentElement;
  }
  return null;
}

export function normalizeDraftText(raw: string): string {
  return raw
    .replace(/[\u200B\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n/g, '\n')
    .trim();
}

export const XAdapter: SiteAdapter = {
  id: 'x',
  siteLabel: 'X.COM',
  matchPatterns: ['https://x.com/*', 'https://twitter.com/*'] as const,

  matchesUrl(url: string): boolean {
    try {
      const parsed = new URL(url);
      return (parsed.protocol === 'https:' || parsed.protocol === 'http:') && X_HOSTS.has(parsed.hostname.toLowerCase());
    } catch {
      return false;
    }
  },

  resolveEditor(target: EventTarget | null): HTMLElement | null {
    const el = asElement(target);
    if (!el) return null;
    if (el.closest(EXCLUDED_CONTAINER_SELECTOR)) return null;

    const tweetBox = el.closest(TWEET_EDITOR_TESTID_SELECTOR);
    if (tweetBox) {
      return resolveEditableInside(tweetBox);
    }

    const draftEditable = el.closest('.public-DraftEditor-content[contenteditable="true"][role="textbox"]');
    if (draftEditable && !draftEditable.closest(EXCLUDED_CONTAINER_SELECTOR)) {
      return draftEditable as HTMLElement;
    }

    return null;
  },

  findEditors(root: ParentNode = document): HTMLElement[] {
    const seen = new Set<HTMLElement>();
    const results: HTMLElement[] = [];
    for (const node of Array.from(root.querySelectorAll(TWEET_EDITOR_TESTID_SELECTOR))) {
      if (node.closest(EXCLUDED_CONTAINER_SELECTOR)) continue;
      const editable = resolveEditableInside(node);
      if (editable && !seen.has(editable)) {
        seen.add(editable);
        results.push(editable);
      }
    }
    return results;
  },

  readPlainText(editor: HTMLElement): string {
    const blocks = editor.querySelectorAll('[data-block="true"]');
    if (blocks.length > 0) {
      const lines = Array.from(blocks).map((block) =>
        normalizeDraftText(block.textContent ?? ''),
      );
      return lines.join('\n').trim();
    }
    const raw = typeof editor.innerText === 'string' ? editor.innerText : (editor.textContent ?? '');
    return normalizeDraftText(raw);
  },

  observeSubmit(
    root: Document,
    onSubmit: (event: EditorSubmitEvent) => void,
  ): () => void {
    const handleClick = (event: MouseEvent) => {
      const el = asElement(event.target);
      if (!el) return;
      const button = el.closest(SUBMIT_BUTTON_SELECTOR);
      if (!button || isDisabledButton(button)) return;
      onSubmit({
        editor: findEditorNearButton(button),
        reason: 'submit-click',
      });
    };

    const handleKeydown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key !== 'Enter') return;
      const editor = XAdapter.resolveEditor(event.target);
      if (!editor) return;
      onSubmit({
        editor,
        reason: 'submit-shortcut',
      });
    };

    root.addEventListener('click', handleClick, true);
    root.addEventListener('keydown', handleKeydown, true);

    return () => {
      root.removeEventListener('click', handleClick, true);
      root.removeEventListener('keydown', handleKeydown, true);
    };
  },
};
