export interface EditorSubmitEvent {
  editor: HTMLElement | null;
  reason: 'submit-click' | 'submit-shortcut';
}

export interface SiteAdapter {
  /** Stable identifier, e.g. 'x' */
  readonly id: string;
  /** Uppercase display label printed on proof card subtitle, e.g. 'X.COM' */
  readonly siteLabel: string;
  /** Chrome extension content script match patterns */
  readonly matchPatterns: readonly string[];
  /** Return true if this adapter owns the given page URL */
  matchesUrl(url: string): boolean;
  /** Resolve an event target to its owning composer editor element, or null */
  resolveEditor(target: EventTarget | null): HTMLElement | null;
  /** List all mounted composer editor elements in the root document */
  findEditors(root?: ParentNode): HTMLElement[];
  /** Read clean plain text from an editor element */
  readPlainText(editor: HTMLElement): string;
  /** Observe publish / reply submission gestures and return an unsubscribe cleanup */
  observeSubmit(
    root: Document,
    onSubmit: (event: EditorSubmitEvent) => void,
  ): () => void;
}
